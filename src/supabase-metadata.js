import { config } from './config.js';

/**
 * Supabase wystawia metadane Authorization Servera pod ścieżką zagnieżdżoną w /auth/v1.
 * Pobieramy je RAZ przy starcie i przekazujemy dalej dosłownie.
 *
 * Zwraca `null`, gdy OAuth Server nie jest jeszcze włączony w dashboardzie — to jest
 * normalny stan na etapie testu transportu, który celowo robimy PRZED autoryzacją.
 * Ścieżka statycznego Bearera działa wtedy normalnie.
 *
 * Natomiast metadane obecne, ale niekompletne (brak DCR, brak PKCE S256) są błędem
 * twardym: proces nie wstaje, bo to konfiguracja, która wygląda na gotową, a nie jest.
 */
export async function fetchAuthorizationServerMetadata() {
    const url = new URL('/.well-known/oauth-authorization-server/auth/v1', config.supabaseUrl);

    let response;
    try {
        response = await fetch(url);
    } catch (cause) {
        console.warn(`[oauth] ${url} nieosiągalne (${cause.message}) — jadę bez OAuth.`);
        return null;
    }

    if (!response.ok) {
        console.warn(
            `[oauth] ${url} zwróciło HTTP ${response.status} — OAuth Server wygląda na wyłączony ` +
                'w Supabase (Authentication → OAuth Server). Statyczny Bearer działa mimo to.'
        );
        return null;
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
