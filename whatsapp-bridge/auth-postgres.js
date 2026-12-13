import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';
import pg from 'pg';

const { Pool } = pg;

/**
 * Persists Baileys WhatsApp authentication state in Neon PostgreSQL so
 * Render container restarts or redeploys do not lose the linked QR session.
 */
export async function usePostgresAuthState(databaseUrl, sessionId = 'default') {
    const pool = new Pool({
        connectionString: databaseUrl,
        ssl: { rejectUnauthorized: false },
        max: 5,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000
    });

    await pool.query(`
        CREATE TABLE IF NOT EXISTS whatsapp_bridge_auth (
            session_id TEXT NOT NULL,
            key_id TEXT NOT NULL,
            data TEXT NOT NULL,
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            PRIMARY KEY (session_id, key_id)
        );
    `);

    const writeData = async (keyId, data) => {
        const serialized = JSON.stringify(data, BufferJSON.replacer);
        await pool.query(
            `INSERT INTO whatsapp_bridge_auth (session_id, key_id, data, updated_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (session_id, key_id)
             DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
            [sessionId, keyId, serialized]
        );
    };

    const readData = async (keyId) => {
        const res = await pool.query(
            'SELECT data FROM whatsapp_bridge_auth WHERE session_id = $1 AND key_id = $2',
            [sessionId, keyId]
        );
        if (!res.rows || res.rows.length === 0) return null;
        return JSON.parse(res.rows[0].data, BufferJSON.reviver);
    };

    const removeData = async (keyId) => {
        await pool.query(
            'DELETE FROM whatsapp_bridge_auth WHERE session_id = $1 AND key_id = $2',
            [sessionId, keyId]
        );
    };

    const clearSession = async () => {
        await pool.query('DELETE FROM whatsapp_bridge_auth WHERE session_id = $1', [sessionId]);
    };

    const creds = (await readData('creds')) || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const result = {};
                    await Promise.all(
                        ids.map(async (id) => {
                            let value = await readData(`${type}-${id}`);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            result[id] = value;
                        })
                    );
                    return result;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category of Object.keys(data)) {
                        for (const id of Object.keys(data[category])) {
                            const value = data[category][id];
                            const keyId = `${category}-${id}`;
                            if (value) {
                                tasks.push(writeData(keyId, value));
                            } else {
                                tasks.push(removeData(keyId));
                            }
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: () => writeData('creds', creds),
        clearSession,
        closePool: () => pool.end()
    };
}
