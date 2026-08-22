import { config } from './config.js';

/**
 * Strona zgody OAuth — jedyna rzecz, którą w tym spike'u piszemy sami.
 * Discovery, /token i /register wystawia Supabase.
 *
 * Brzydka celowo. Wygląd strony zgody jest w makietach Figma i wejdzie w fazie 6,
 * nie tutaj — spike sprawdza, czy ta ścieżka w ogóle się domyka.
 */
export function renderConsentPage() {
    const runtime = JSON.stringify({
        supabaseUrl: config.supabaseUrl,
        supabaseAnonKey: config.supabaseAnonKey
    });

    return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Zgoda na dostęp</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 34rem; margin: 4rem auto; padding: 0 1rem; line-height: 1.5; }
  button { font: inherit; padding: .6rem 1.2rem; margin-right: .5rem; cursor: pointer; }
  input { font: inherit; padding: .5rem; width: 100%; box-sizing: border-box; margin: .5rem 0; }
  pre { background: #f4f4f4; padding: .75rem; overflow-x: auto; font-size: .8rem; }
  .err { color: #b00; }
</style>
</head>
<body>
<h1>Zgoda na dostęp</h1>
<div id="app">Ładowanie…</div>
<pre id="log"></pre>

<script type="module">
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.112.3';

const RUNTIME = ${runtime};
const app = document.getElementById('app');
const logBox = document.getElementById('log');

function log(...parts) {
    logBox.textContent += parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p, null, 2))).join(' ') + '\\n';
}

const supabase = createClient(RUNTIME.supabaseUrl, RUNTIME.supabaseAnonKey, {
    auth: { detectSessionInUrl: true, flowType: 'pkce' }
});

// Supabase przekazuje authorization_id w query. To jest ta wartość, którą MUSIMY
// przenieść przez logowanie magic linkiem — kryterium sukcesu nr 4.
const authorizationId = new URL(window.location.href).searchParams.get('authorization_id');

async function main() {
    if (!authorizationId) {
        app.innerHTML = '<p class="err">Brak <code>authorization_id</code> w adresie. Ta strona jest wywoływana przez Supabase, nie otwiera się ją ręcznie.</p>';
        return;
    }

    const { data: { session } } = await supabase.auth.getSession();
    log('authorization_id =', authorizationId);
    log('sesja =', session ? session.user.email : 'BRAK');

    if (!session) return renderLogin();
    return renderConsent(session);
}

function renderLogin() {
    app.innerHTML = \`
      <p>Zaloguj się, żeby zdecydować o dostępie.</p>
      <input id="email" type="email" placeholder="twój@email.pl" autocomplete="email">
      <button id="send">Wyślij magic link</button>
      <p id="sent"></p>\`;

    document.getElementById('send').onclick = async () => {
        const email = document.getElementById('email').value.trim();
        if (!email) return;
        // Powrót DOKŁADNIE na ten sam adres — z zachowanym authorization_id.
        const { error } = await supabase.auth.signInWithOtp({
            email,
            options: { emailRedirectTo: window.location.href }
        });
        document.getElementById('sent').textContent = error
            ? 'Błąd: ' + error.message
            : 'Sprawdź skrzynkę. Link wraca na tę stronę z zachowanym authorization_id.';
        if (error) log('signInWithOtp error', error);
    };
}

function line(label, value) {
    const p = document.createElement('p');
    p.append(label);
    const strong = document.createElement('strong');
    strong.textContent = String(value);
    p.append(strong);
    return p;
}

function button(id, label) {
    const b = document.createElement('button');
    b.id = id;
    b.textContent = label;
    return b;
}

async function renderConsent(session) {
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (error) {
        app.innerHTML = '<p class="err">Nie udało się pobrać szczegółów autoryzacji.</p>';
        log('getAuthorizationDetails error', error);
        return;
    }

    // Zgoda już udzielona wcześniej — Supabase od razu zwraca redirect.
    if (!('authorization_id' in data)) {
        log('auto-approve, redirect →', data.redirect_url);
        window.location.href = data.redirect_url;
        return;
    }

    // UWAGA: client_name pochodzi z Dynamic Client Registration, czyli wpisuje je
    // dowolny podmiot rejestrujący klienta. Wstawiane przez textContent, nigdy innerHTML —
    // ta strona stoi na APP_ORIGIN, tam gdzie leży sesja Supabase.
    app.replaceChildren(
        line('Zalogowany jako ', session.user.email),
        line('Prosi o dostęp: ', data.client.client_name ?? data.client.client_id),
        line('Zakres: ', data.scope || '(brak)'),
        line('Powrót do: ', data.redirect_uri),
        button('allow', 'Zezwól'),
        button('deny', 'Odmów')
    );

    document.getElementById('allow').onclick = () => decide('approveAuthorization');
    document.getElementById('deny').onclick = () => decide('denyAuthorization');
}

// skipBrowserRedirect: true, żeby przed skokiem zobaczyć docelowy adres w logu.
// Przy diagnozowaniu rekonektu (kryterium 3) to jest ta informacja, której się szuka.
async function decide(method) {
    const { data, error } = await supabase.auth.oauth[method](authorizationId, { skipBrowserRedirect: true });
    if (error) {
        app.innerHTML = '<p class="err">' + method + ' nie powiodło się.</p>';
        log(method + ' error', error);
        return;
    }
    log(method + ' → ', data.redirect_url);
    window.location.href = data.redirect_url;
}

main().catch((err) => {
    app.innerHTML = '<p class="err">Błąd: ' + err.message + '</p>';
    log('exception', err.message);
});
</script>
</body>
</html>`;
}
