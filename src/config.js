/** Konfiguracja spike'a. Wszystko z ENV — zero wartości zaszytych w kodzie. */

function required(name) {
    const value = process.env[name];
    if (!value) throw new Error(`Brak wymaganej zmiennej środowiskowej: ${name}`);
    return value;
}

export const config = {
    port: Number(process.env.PORT ?? 3000),
    /** Publiczny URL tej aplikacji, np. https://oferty-app-dev.akademiaautomatyzacji.com */
    appOrigin: required('APP_ORIGIN'),
    /** Adres projektu Supabase, np. https://abcdefgh.supabase.co */
    supabaseUrl: required('SUPABASE_URL'),
    /** Klucz anon (publiczny z założenia — ląduje też do przeglądarki na stronie zgody). */
    supabaseAnonKey: required('SUPABASE_ANON_KEY'),
    /** Statyczny token dla Claude Code — ścieżka bez OAuth. */
    staticToken: required('SPIKE_STATIC_TOKEN')
};

export const mcpServerUrl = new URL('/mcp', config.appOrigin);
export const allowedHostnames = [new URL(config.appOrigin).hostname];
