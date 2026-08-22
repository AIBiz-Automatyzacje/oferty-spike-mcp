import { createServer } from 'node:http';

import { toNodeHandler } from '@modelcontextprotocol/node';
import {
    createMcpHandler,
    getOAuthProtectedResourceMetadataUrl,
    hostHeaderValidationResponse,
    oauthMetadataResponse,
    requireBearerAuth
} from '@modelcontextprotocol/server';

import { allowedHostnames, config, mcpServerUrl } from './config.js';
import { renderConsentPage } from './consent.js';
import { buildMcpServer } from './mcp.js';
import { fetchAuthorizationServerMetadata } from './supabase-metadata.js';
import { verifier } from './verifier.js';

const oauthMetadata = await fetchAuthorizationServerMetadata();

const authMetadataOptions = oauthMetadata
    ? { oauthMetadata, resourceServerUrl: mcpServerUrl, resourceName: 'Oferty Online (spike)' }
    : null;

const mcpHandler = createMcpHandler(() => buildMcpServer(), {
    onerror: (error) => console.error('[mcp]', error)
});

const gate = requireBearerAuth({
    verifier,
    // Bez tokenu odpowiadamy 401 z WWW-Authenticate wskazującym Protected Resource Metadata.
    // To jest „lazy authentication" — klient dowiaduje się z odpowiedzi, gdzie iść po token.
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpServerUrl)
});

async function handleMcpFetch(request) {
    // Domyślne guardy SDK są uzbrojone pod localhost — na produkcyjnym hoście
    // dałyby 403. Podajemy własny allowlist z APP_ORIGIN.
    const hostRejection = hostHeaderValidationResponse(request, allowedHostnames);
    if (hostRejection) return hostRejection;

    if (authMetadataOptions) {
        const metadata = oauthMetadataResponse(request, authMetadataOptions);
        if (metadata) return metadata;
    }

    const auth = await gate(request);
    if (auth instanceof Response) return auth;

    console.log('[mcp] wywołanie, ścieżka autoryzacji:', auth.extra?.path, 'client:', auth.clientId);
    return mcpHandler.fetch(request, { authInfo: auth });
}

const nodeMcpHandler = toNodeHandler({ fetch: handleMcpFetch });

const server = createServer((req, res) => {
    const path = new URL(req.url, config.appOrigin).pathname;

    if (path === '/mcp' || path.startsWith('/.well-known/')) {
        return nodeMcpHandler(req, res);
    }

    if (path === '/oauth/consent') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(renderConsentPage());
    }

    // Health check pinguje PROCES, nie Supabase — inaczej awaria Supabase
    // zdejmuje serwis z ruchu w jedynym momencie, w którym cache mógłby uratować oferty.
    if (path === '/healthz') {
        res.writeHead(200, { 'content-type': 'text/plain' });
        return res.end('ok');
    }

    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('nie ma');
});

server.listen(config.port, '0.0.0.0', () => {
    console.log(`[spike] nasłuchuję na :${config.port}`);
    console.log(`[spike] MCP:     ${mcpServerUrl}`);
    console.log(`[spike] zgoda:   ${new URL('/oauth/consent', config.appOrigin)}`);
    console.log(`[spike] issuer:  ${oauthMetadata ? oauthMetadata.issuer : 'BRAK — OAuth Server wyłączony w Supabase'}`);
});
