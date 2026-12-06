const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const SUPABASE_URL = 'https://jrbcrgfgujsejobmclix.supabase.co';
const SUPABASE_KEY = 'sb_publishable_l3aStCvJbn5AoyYVvEf3sw_ZAJxMAoF';

const TABLE_CONFLICT_KEY = {
    configuracoes: 'chave'
};

function parseTuple(sql, startIdx) {
    const values = [];
    let i = startIdx;
    const len = sql.length;

    while (i < len) {
        while (i < len && /\s/.test(sql[i])) i++;
        if (i >= len) break;
        if (sql[i] === ')') {
            return { values, nextIdx: i + 1 };
        }
        if (sql[i] === '\'') {
            i++;
            let str = '';
            while (i < len) {
                if (sql[i] === '\'') {
                    if (sql[i + 1] === '\'') {
                        str += '\'';
                        i += 2;
                    } else {
                        i++;
                        break;
                    }
                } else {
                    str += sql[i++];
                }
            }
            values.push(str);
        } else {
            let token = '';
            while (i < len && sql[i] !== ',' && sql[i] !== ')') {
                token += sql[i++];
            }
            const trimmed = token.trim();
            if (/^null$/i.test(trimmed)) values.push(null);
            else if (/^true$/i.test(trimmed)) values.push(true);
            else if (/^false$/i.test(trimmed)) values.push(false);
            else if (/^-?\d+(\.\d+)?$/.test(trimmed)) values.push(Number(trimmed));
            else values.push(trimmed);
        }

        while (i < len && /\s/.test(sql[i])) i++;
        if (sql[i] === ',') i++;
    }
    throw new Error('Tupla SQL incompleta (arquivo parece cortado antes do ")" final).');
}

function extractInserts(sqlText) {
    const entries = [];
    const rawStatements = [];
    const headerRe = /INSERT\s+INTO\s+(?:public\.)?([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*/gi;
    let match;

    while ((match = headerRe.exec(sqlText)) !== null) {
        const table = match[1].toLowerCase();
        const columns = match[2].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
        let cursor = headerRe.lastIndex;

        while (cursor < sqlText.length) {
            while (cursor < sqlText.length && /\s/.test(sqlText[cursor])) cursor++;
            if (sqlText[cursor] !== '(') break;

            const stmtStart = cursor;
            const { values, nextIdx } = parseTuple(sqlText, cursor + 1);
            cursor = nextIdx;

            if (values.length !== columns.length) {
                throw new Error(`Tabela ${table}: quantidade de colunas (${columns.length}) difere dos valores (${values.length}).`);
            }

            const row = {};
            columns.forEach((col, idx) => { row[col] = values[idx]; });
            entries.push({ table, row });

            const conflictCol = TABLE_CONFLICT_KEY[table] || 'id';
            const updateCols = columns.filter(c => c !== conflictCol);
            const singleValuesSlice = sqlText.slice(stmtStart, nextIdx);
            const conflictClause = updateCols.length
                ? `ON CONFLICT (${conflictCol}) DO UPDATE SET ${updateCols.map(c => `${c} = EXCLUDED.${c}`).join(', ')};`
                : `ON CONFLICT (${conflictCol}) DO NOTHING;`;
            rawStatements.push(
                `INSERT INTO public.${table} (${columns.join(', ')}) VALUES ${singleValuesSlice}\n${conflictClause}`
            );

            while (cursor < sqlText.length && /\s/.test(sqlText[cursor])) cursor++;
            if (sqlText[cursor] === ',') {
                cursor++;
                continue;
            }
            break;
        }
        headerRe.lastIndex = cursor;
    }

    return { entries, rawStatements };
}

function splitSqlToFiles(rawStatements, outDir, maxBytes = 1500 * 1024) {
    fs.mkdirSync(outDir, { recursive: true });
    let part = 1;
    let chunk = ['ALTER TABLE public.cnhs ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT \'Ativo\';\n'];
    let size = Buffer.byteLength(chunk[0], 'utf8');
    const createdFiles = [];

    for (const stmt of rawStatements) {
        const stmtBytes = Buffer.byteLength(stmt + '\n\n', 'utf8');
        if (chunk.length > 1 && size + stmtBytes > maxBytes) {
            const pFile = path.join(outDir, `parte_${String(part).padStart(2, '0')}.sql`);
            fs.writeFileSync(pFile, chunk.join('\n'), 'utf8');
            createdFiles.push(pFile);
            part++;
            chunk = [];
            size = 0;
        }
        chunk.push(stmt + '\n');
        size += stmtBytes;
    }

    if (chunk.length > 0) {
        const pFile = path.join(outDir, `parte_${String(part).padStart(2, '0')}.sql`);
        fs.writeFileSync(pFile, chunk.join('\n'), 'utf8');
        createdFiles.push(pFile);
    }
    return createdFiles;
}

function readWindowsClipboard() {
    try {
        return execFileSync(
            'powershell',
            ['-NoProfile', '-Command', '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-Clipboard -Raw'],
            { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
        ) || '';
    } catch (e) {
        return '';
    }
}

async function upsertRow(table, row) {
    const conflictCol = TABLE_CONFLICT_KEY[table] || 'id';
    const endpoint = `${SUPABASE_URL}/rest/v1/${table}?on_conflict=${conflictCol}`;
    const headers = {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates,return=minimal'
    };

    let res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(row) });
    if (!res.ok) {
        const text = await res.text();
        if (table === 'cnhs' && text.includes('status') && Object.prototype.hasOwnProperty.call(row, 'status')) {
            const copy = Object.assign({}, row);
            delete copy.status;
            res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(copy) });
            if (res.ok) return { ok: true, warnedStatus: true };
            throw new Error(await res.text());
        }
        throw new Error(`HTTP ${res.status}: ${text}`);
    }
    return { ok: true, warnedStatus: false };
}

(async () => {
    const args = process.argv.slice(2);
    const dryRun = args.includes('--dry-run');
    const splitMode = args.includes('--dividir');
    const forceClipboard = args.includes('--clipboard');
    const defaultSqlPath = path.join(__dirname, '08_cnhs_importar.sql');
    const fileArg = args.find(a => !a.startsWith('--')) || defaultSqlPath;
    const targetFile = path.resolve(fileArg);

    let sqlText = fs.existsSync(targetFile) ? fs.readFileSync(targetFile, 'utf8') : '';
    let parsed = extractInserts(sqlText);

    if ((forceClipboard || (parsed.entries.length === 0 && !dryRun)) && process.platform === 'win32') {
        const clip = readWindowsClipboard();
        if (/INSERT\s+INTO/i.test(clip)) {
            console.log(`SQL detectada na Área de Transferência (${(Buffer.byteLength(clip, 'utf8') / (1024 * 1024)).toFixed(2)} MB). Salvando em ${path.basename(defaultSqlPath)}...`);
            const header = "ALTER TABLE public.cnhs ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'Ativo';\n\n";
            fs.writeFileSync(defaultSqlPath, header + clip, 'utf8');
            sqlText = clip;
            parsed = extractInserts(sqlText);
        }
    }

    const { entries, rawStatements } = parsed;
    if (entries.length === 0) {
        console.log('Nenhum INSERT INTO encontrado em:', targetFile);
        console.log('1) Copie sua SQL completa (Ctrl+C) e dê dois cliques em importar_cnhs_direto.cmd, OU');
        console.log('2) Cole a SQL dentro de:', defaultSqlPath);
        process.exit(dryRun ? 0 : 1);
    }

    console.log(`Encontrados ${entries.length} registro(s) prontos para processar.`);

    if (splitMode) {
        const outDir = path.join(__dirname, 'partes_cnhs');
        const files = splitSqlToFiles(rawStatements, outDir);
        console.log(`Dividido em ${files.length} arquivo(s) menores em ${outDir}:`);
        files.forEach(f => console.log(' -', path.basename(f), Math.round(fs.statSync(f).size / 1024) + ' KB'));
        return;
    }

    if (dryRun) {
        console.log('DRY RUN OK:', entries.map(e => `${e.table}:${e.row.id || e.row.chave || ''}`).join(', '));
        return;
    }

    let okCount = 0;
    let warnStatus = false;
    for (let idx = 0; idx < entries.length; idx++) {
        const { table, row } = entries[idx];
        const label = row.nome_cnh || row.paciente_nome || row.nome || row.chave || '';
        const idVal = row.id || row.chave || (idx + 1);
        process.stdout.write(`[${idx + 1}/${entries.length}] ${table} -> ${idVal}${label ? ' (' + label + ')' : ''}... `);
        try {
            const res = await upsertRow(table, row);
            if (res.warnedStatus) warnStatus = true;
            okCount++;
            console.log('OK');
        } catch (err) {
            console.log('ERRO:', err.message);
        }
    }

    console.log(`\nConcluído: ${okCount}/${entries.length} registros enviados para o Supabase.`);
    if (warnStatus) {
        console.log('Aviso: a coluna "status" ainda não existia na tabela cnhs; rode 00_SETUP_NOVO_BANCO.sql no SQL Editor se precisar dela.');
    }
})();
