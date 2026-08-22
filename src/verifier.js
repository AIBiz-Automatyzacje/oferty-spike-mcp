import { OAuthError, OAuthErrorCode } from '@modelcontextprotocol/server';

import { config } from './config.js';

const HOUR_SECONDS = 3600;

function invalidToken(message) {
    return new OAuthError(OAuthErrorCode.InvalidToken, message);
}

/**
 * Dwie ścieżki autoryzacji z jednym interfejsem — dokładnie tak, jak przewiduje architektura:
 * statyczny Bearer dla Claude Code i token Supabase dla aplikacji Claude (OAuth).
 *
 * Spike: statyczny token porównujemy ze zmienną ENV. W produkcie będzie to token
 * z bazy, per użytkownik, wyłączalny z dashboardu.
 */
export const verifier = {
    async verifyAccessToken(token) {
        if (token === config.staticToken) {
            return {
                token,
                clientId: 'claude-code-static',
                scopes: [],
                expiresAt: Math.floor(Date.now() / 1000) + HOUR_SECONDS,
                extra: { path: 'static-bearer' }
            };
        }
        return verifySupabaseToken(token);
    }
};

/**
 * Weryfikacja przez odpytanie Supabase o użytkownika tym tokenem.
 * Świadomie zamiast lokalnej walidacji JWT — spike ma odpowiedzieć na pytanie
 * „czy token dociera do wywołania narzędzia", a nie zoptymalizować ścieżkę gorącą.
 * W produkcie: weryfikacja podpisu lokalnie, bez round-tripu na każde żądanie.
 */
async function verifySupabaseToken(token) {
    let response;
    try {
        response = await fetch(new URL('/auth/v1/user', config.supabaseUrl), {
            headers: { Authorization: `Bearer ${token}`, apikey: config.supabaseAnonKey }
        });
    } catch (cause) {
        throw new OAuthError(OAuthErrorCode.ServerError, `Supabase nieosiągalne: ${cause.message}`);
    }

    if (!response.ok) {
        throw invalidToken(`Supabase odrzucił token (HTTP ${response.status})`);
    }

    const user = await response.json();
    return {
        token,
        clientId: user.id,
        scopes: [],
        expiresAt: readExpiry(token),
        extra: { path: 'supabase-oauth', email: user.email, userId: user.id }
    };
}

/** Odczyt `exp` z payloadu JWT. Bearer-auth w SDK odrzuca tokeny bez wygaśnięcia. */
function readExpiry(token) {
    const payload = token.split('.')[1];
    if (!payload) throw invalidToken('Token nie jest JWT — brak payloadu');

    let claims;
    try {
        claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch (cause) {
        throw invalidToken(`Nie udało się odczytać payloadu JWT: ${cause.message}`);
    }

    if (typeof claims.exp !== 'number') throw invalidToken('Token bez claimu `exp`');
    return claims.exp;
}
