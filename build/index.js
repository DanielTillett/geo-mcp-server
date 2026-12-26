#!/usr/bin/env node
/**
 * GEO (Gene Expression Omnibus) MCP Server
 * Single-tool server providing access to NCBI GEO datasets,
 * profiles, series, samples, and platforms via E-utilities.
 */
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema, } from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function txt(data) {
    return {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    };
}
function err(msg) {
    return {
        content: [{ type: 'text', text: JSON.stringify({ error: msg }) }],
        isError: true,
    };
}
// ---------------------------------------------------------------------------
// API client
// ---------------------------------------------------------------------------
const BASE_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const api = axios.create({
    baseURL: BASE_URL,
    timeout: 30000,
    headers: {
        Accept: 'application/json',
        'User-Agent': 'GEO-MCP-Server/1.0.0',
    },
    params: {
        tool: 'nanoclaw',
        email: process.env.NCBI_EMAIL,
        retmode: 'json',
    },
});
// E-utilities can report failures in an HTTP 200 response.
api.interceptors.response.use(response => {
    const body = response.data;
    if (body?.error || body?.esearchresult?.error) {
        throw new Error(String(body.error ?? body.esearchresult.error));
    }
    if (response.config.url === '/esearch.fcgi') {
        const result = body?.esearchresult;
        if (!Array.isArray(result?.idlist) || !/^\d+$/.test(String(result.count))) {
            throw new Error('Invalid NCBI search response');
        }
        for (const [name, errors] of Object.entries(result.errorlist ?? {})) {
            if (name === 'phrasesnotfound' && Array.isArray(errors)) {
                if (errors.length)
                    result.unmatched_phrases = errors;
            }
            else if (!Array.isArray(errors) || errors.length) {
                throw new Error('NCBI could not apply the complete search term');
            }
        }
        const { retstart = 0, retmax = 20 } = response.config.params;
        const expected = Math.max(0, Math.min(retmax, Number(result.count) - retstart));
        if (result.idlist.length !== expected || new Set(result.idlist).size !== expected) {
            throw new Error('Incomplete NCBI search page');
        }
    }
    if (response.config.url === '/esummary.fcgi') {
        const result = body?.result;
        const ids = String(response.config.params.id).split(',');
        if (!Array.isArray(result?.uids) || ids.some(id => !result[id] || result[id].error)) {
            throw new Error('NCBI returned incomplete or invalid summaries');
        }
    }
    return response;
});
// ---------------------------------------------------------------------------
// Method handlers
// ---------------------------------------------------------------------------
async function searchDatasets(args) {
    const query = args.query;
    if (!query)
        return err('query is required');
    const limit = args.limit || 20;
    const res = await api.get('/esearch.fcgi', {
        params: { db: 'gds', term: query, retmax: limit },
    });
    const data = res.data?.esearchresult;
    return txt({
        count: parseInt(data?.count || '0', 10),
        ids: data?.idlist || [],
        unmatched_phrases: data?.unmatched_phrases,
        query_translation: data?.querytranslation || query,
    });
}
async function getDatasetSummary(args) {
    const ids = args.ids;
    if (!ids || ids.length === 0)
        return err('ids array is required');
    const res = await api.get('/esummary.fcgi', {
        params: { db: 'gds', id: ids.join(',') },
    });
    const result = res.data?.result;
    if (!result)
        return err('No results returned');
    const records = ids
        .filter((id) => result[id])
        .map((id) => {
        const r = result[id];
        return {
            id,
            accession: r.accession || '',
            title: r.title || '',
            summary: r.summary || '',
            organism: r.taxon || '',
            n_samples: r.n_samples || 0,
            platform: r.gpl || '',
            series: r.gse || '',
            type: r.gdstype || '',
            pubmed_ids: r.pubmedids || [],
            update_date: r.pdat || '',
        };
    });
    return txt({ total: records.length, records });
}
async function searchProfiles(args) {
    const query = args.query;
    if (!query)
        return err('query is required');
    const limit = args.limit || 20;
    const res = await api.get('/esearch.fcgi', {
        params: { db: 'geoprofiles', term: query, retmax: limit },
    });
    const data = res.data?.esearchresult;
    return txt({
        count: parseInt(data?.count || '0', 10),
        ids: data?.idlist || [],
        unmatched_phrases: data?.unmatched_phrases,
        query_translation: data?.querytranslation || query,
    });
}
async function getSeriesInfo(args) {
    const accession = args.accession?.trim().toUpperCase();
    if (!accession || !/^GSE\d+$/.test(accession))
        return err('Expected a GSE accession');
    // Search for the GDS entry by accession
    const searchRes = await api.get('/esearch.fcgi', {
        params: { db: 'gds', term: `${accession}[Accession]`, retmax: 10 },
    });
    const ids = searchRes.data?.esearchresult?.idlist || [];
    if (ids.length === 0)
        return err(`No GDS entries found for accession ${accession}`);
    const summaryRes = await api.get('/esummary.fcgi', {
        params: { db: 'gds', id: ids.join(',') },
    });
    const result = summaryRes.data?.result;
    if (!result)
        return err('No summary data returned');
    const records = ids
        .filter((id) => result[id])
        .map((id) => {
        const r = result[id];
        return {
            id,
            accession: r.accession || '',
            title: r.title || '',
            summary: r.summary || '',
            organism: r.taxon || '',
            n_samples: r.n_samples || 0,
            platform: r.gpl || '',
            series: r.gse || '',
            type: r.gdstype || '',
            pubmed_ids: r.pubmedids || [],
            update_date: r.pdat || '',
            samples: r.samples || [],
        };
    });
    return txt({ accession, results: records, unmatched_phrases: searchRes.data.esearchresult.unmatched_phrases });
}
async function getSampleInfo(args) {
    const accession = args.accession?.trim().toUpperCase();
    if (!accession || !/^GSM\d+$/.test(accession))
        return err('Expected a GSM accession');
    const searchRes = await api.get('/esearch.fcgi', {
        params: { db: 'gds', term: `${accession}[Accession]`, retmax: 10 },
    });
    const ids = searchRes.data?.esearchresult?.idlist || [];
    if (ids.length === 0)
        return err(`No GDS entries found for accession ${accession}`);
    const summaryRes = await api.get('/esummary.fcgi', {
        params: { db: 'gds', id: ids.join(',') },
    });
    const result = summaryRes.data?.result;
    if (!result)
        return err('No summary data returned');
    const records = ids
        .filter((id) => result[id])
        .map((id) => {
        const r = result[id];
        return {
            id,
            accession: r.accession || '',
            title: r.title || '',
            summary: r.summary || '',
            organism: r.taxon || '',
            platform: r.gpl || '',
            series: r.gse || '',
            type: r.gdstype || '',
        };
    });
    return txt({ accession, results: records, unmatched_phrases: searchRes.data.esearchresult.unmatched_phrases });
}
async function getPlatformInfo(args) {
    const accession = args.accession?.trim().toUpperCase();
    if (!accession || !/^GPL\d+$/.test(accession))
        return err('Expected a GPL accession');
    const searchRes = await api.get('/esearch.fcgi', {
        params: { db: 'gds', term: `${accession}[Accession]`, retmax: 10 },
    });
    const ids = searchRes.data?.esearchresult?.idlist || [];
    if (ids.length === 0)
        return err(`No GDS entries found for accession ${accession}`);
    const summaryRes = await api.get('/esummary.fcgi', {
        params: { db: 'gds', id: ids.join(',') },
    });
    const result = summaryRes.data?.result;
    if (!result)
        return err('No summary data returned');
    const records = ids
        .filter((id) => result[id])
        .map((id) => {
        const r = result[id];
        return {
            id,
            accession: r.accession || '',
            title: r.title || '',
            summary: r.summary || '',
            organism: r.taxon || '',
            n_samples: r.n_samples || 0,
            platform: r.gpl || '',
            type: r.gdstype || '',
        };
    });
    return txt({ accession, results: records, unmatched_phrases: searchRes.data.esearchresult.unmatched_phrases });
}
async function searchByGene(args) {
    const gene = args.gene;
    if (!gene)
        return err('gene is required');
    const organism = args.organism || 'Homo sapiens';
    const limit = args.limit || 20;
    const term = `${gene}[Gene Name] AND ${organism}[Organism]`;
    const res = await api.get('/esearch.fcgi', {
        params: { db: 'geoprofiles', term, retmax: limit },
    });
    const data = res.data?.esearchresult;
    return txt({
        gene,
        organism,
        count: parseInt(data?.count || '0', 10),
        ids: data?.idlist || [],
        unmatched_phrases: data?.unmatched_phrases,
        query_translation: data?.querytranslation || term,
    });
}
async function getDownloadLinks(args) {
    const accession = args.accession;
    if (!accession)
        return err('accession is required (e.g., GSE12345)');
    // Validate GSE accession format
    const match = accession.match(/^GSE(\d+)$/i);
    if (!match)
        return err('accession must be a GSE ID (e.g., GSE12345)');
    const numericPart = match[1];
    // Build the directory prefix: GSE{nnn}nnn
    // For GSE123456 -> GSE123nnn, for GSE1234 -> GSE1nnn
    const prefix = numericPart.length <= 3
        ? 'GSEnnn'
        : 'GSE' + numericPart.slice(0, numericPart.length - 3) + 'nnn';
    const ftpBase = `https://ftp.ncbi.nlm.nih.gov/geo/series/${prefix}/${accession.toUpperCase()}`;
    return txt({
        accession: accession.toUpperCase(),
        ftp_base: ftpBase,
        urls: {
            series_matrix: `${ftpBase}/matrix/`,
            soft_format: `${ftpBase}/soft/`,
            miniml_format: `${ftpBase}/miniml/`,
            supplementary_files: `${ftpBase}/suppl/`,
        },
        note: 'These are constructed HTTPS URLs based on NCBI GEO naming conventions. Files may include .txt.gz (matrix), .soft.gz (SOFT), .xml.tgz (MINiML), and various supplementary files.',
    });
}
// ---------------------------------------------------------------------------
// Server setup
// ---------------------------------------------------------------------------
const METHODS = [
    'search_datasets',
    'get_dataset_summary',
    'search_profiles',
    'get_series_info',
    'get_sample_info',
    'get_platform_info',
    'search_by_gene',
    'get_download_links',
];
const server = new Server({ name: 'geo-server', version: '1.0.0' }, { capabilities: { tools: {} } });
const catalog = {
    tools: [
        {
            name: 'geo_data',
            description: 'Query the NCBI Gene Expression Omnibus (GEO) for datasets, gene expression profiles, series, samples, and platforms. Search by keywords, gene names, or accession IDs. Choose a method and supply its parameters.',
            inputSchema: {
                type: 'object',
                properties: {
                    method: {
                        type: 'string',
                        enum: METHODS,
                        description: [
                            'search_datasets - Search GEO DataSets by keyword',
                            'get_dataset_summary - Get summaries for GEO dataset IDs',
                            'search_profiles - Search GEO Profiles for gene expression',
                            'get_series_info - Fetch info about a GSE series by accession',
                            'get_sample_info - Fetch info about a GSM sample by accession',
                            'get_platform_info - Fetch info about a GPL platform by accession',
                            'search_by_gene - Find expression datasets for a gene and organism',
                            'get_download_links - Get FTP download URLs for a GSE accession',
                        ].join('\n'),
                    },
                    query: {
                        type: 'string', pattern: '\\S',
                        description: 'Search query for search_datasets and search_profiles.',
                    },
                    gene: {
                        type: 'string', pattern: '\\S',
                        description: 'Gene name for search_by_gene (e.g., BRCA1, TP53).',
                    },
                    organism: {
                        type: 'string', pattern: '\\S',
                        description: 'Organism filter for search_by_gene (default: "Homo sapiens").',
                    },
                    accession: {
                        type: 'string', pattern: '\\S',
                        description: 'GEO accession ID (GSE, GSM, or GPL) for get_series_info, get_sample_info, get_platform_info, get_download_links.',
                    },
                    ids: {
                        type: 'array',
                        items: { type: 'string', pattern: '\\S' },
                        minItems: 1, maxItems: 500,
                        description: 'Array of GDS IDs for get_dataset_summary.',
                    },
                    limit: {
                        type: 'integer', minimum: 1, maximum: 500,
                        description: 'Max results to return (default: 20).',
                    },
                },
                required: ['method'],
                additionalProperties: false,
            },
        },
    ],
};
const validate = new AjvJsonSchemaValidator().getValidator(catalog.tools[0].inputSchema);
server.setRequestHandler(ListToolsRequestSchema, async () => catalog);
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    if (request.params.name !== 'geo_data') {
        return err(`Unknown tool: ${request.params.name}`);
    }
    const args = (request.params.arguments ?? {});
    const check = validate(args);
    if (!check.valid)
        return err(check.errorMessage);
    const method = args.method;
    try {
        switch (method) {
            case 'search_datasets':
                return await searchDatasets(args);
            case 'get_dataset_summary':
                return await getDatasetSummary(args);
            case 'search_profiles':
                return await searchProfiles(args);
            case 'get_series_info':
                return await getSeriesInfo(args);
            case 'get_sample_info':
                return await getSampleInfo(args);
            case 'get_platform_info':
                return await getPlatformInfo(args);
            case 'search_by_gene':
                return await searchByGene(args);
            case 'get_download_links':
                return await getDownloadLinks(args);
            default:
                return err(`Unknown method: ${method}. Valid: ${METHODS.join(', ')}`);
        }
    }
    catch (e) {
        const axErr = e;
        if (axErr.response) {
            return err(`NCBI API ${axErr.response.status}: ${axErr.response.statusText}`);
        }
        return err(e instanceof Error ? e.message : String(e));
    }
});
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('GEO MCP Server running on stdio');
}
main().catch((e) => {
    console.error('Server error:', e);
    process.exit(1);
});
