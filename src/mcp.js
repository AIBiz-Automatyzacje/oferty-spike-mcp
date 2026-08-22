import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';

/**
 * Jedno narzędzie-atrapa. Celowo NIE ma tu `pobierz_szablon` ani `opublikuj_oferte` —
 * spike odpowiada na pytanie o autoryzację, nie o kształt narzędzi produktu.
 *
 * `ping` zwraca tożsamość odczytaną z tokenu, bo to jest właśnie kryterium sukcesu nr 2:
 * nie „flow OAuth się zakończył", tylko „token dotarł do wywołania narzędzia".
 */
export function buildMcpServer() {
    const server = new McpServer({ name: 'oferty-spike', version: '0.0.0' });

    server.registerTool(
        'ping',
        {
            title: 'Ping',
            description: 'Zwraca kim jesteś według tokenu, którym przyszło to wywołanie.',
            inputSchema: z.object({})
        },
        async (_args, ctx) => {
            const auth = ctx.http?.authInfo;
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(
                            {
                                pong: true,
                                sciezka_autoryzacji: auth?.extra?.path ?? 'BRAK',
                                client_id: auth?.clientId ?? null,
                                email: auth?.extra?.email ?? null,
                                czas: new Date().toISOString()
                            },
                            null,
                            2
                        )
                    }
                ]
            };
        }
    );

    return server;
}
