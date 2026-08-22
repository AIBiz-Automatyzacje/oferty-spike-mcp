import { config } from './config.js';

/**
 * Supabase wystawia metadane Authorization Servera pod ścieżką zagnieżdżoną w /auth/v1.
 * Pobieramy je RAZ przy starcie i przekazujemy dalej dosłownie — fail fast:
 * jeśli OAuth Server nie jest włączony w dashboardzie, proces nie wstanie
 * i zobaczysz to od razu w logach Coolify, a nie po godzinie klikania w Claude.
 */
export async function fetchAuthorizationServerMetadata() {
    const url = new URL('/.well-known/oauth-authorization-server/auth/v1', config.supabaseUrl);

    let response;
    try {
        response = await fetch(url);
    } catch (cause) {
        throw new Error(`Nie udało się pobrać metadanych OAuth z ${url}: ${cause.message}`);
    }

    if (!response.ok) {
        throw new Error(
            `${url} zwróciło HTTP ${response.status}. ` +
                'Sprawdź, czy w Supabase jest włączone Authentication → OAuth Server.'
        );
    }

    const metadata = await response.json();

    // Bez DCR aplikacja Claude nie podłączy connectora bez ręcznego client_id.
    if (!metadata.registration_endpoint) {
        throw new Error(
            'Metadane nie zawierają `registration_endpoint` — Dynamic Client Registration ' +
                'jest wyłączone w Supabase. Aplikacja Claude tego wymaga.'
        );
    }

    // Claude zawsze wysyła code_challenge; serwer musi S256 wspierać i deklarować.
    const pkce = metadata.code_challenge_methods_supported ?? [];
    if (!pkce.includes('S256')) {
        throw new Error(`Authorization Server nie deklaruje PKCE S256 (ma: ${pkce.join(', ') || 'nic'}).`);
    }

    return metadata;
}
