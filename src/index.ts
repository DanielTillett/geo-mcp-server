#!/usr/bin/env node

/**
 * GEO (Gene Expression Omnibus) MCP Server
 * Single-tool server providing access to NCBI GEO datasets,
 * profiles, series, samples, and platforms via E-utilities.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import axios, { AxiosInstance, AxiosError } from 'axios';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function txt(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

function err(msg: string) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify({ error: msg }) }],
    isError: true as const,
  };
}

// ---------------------------------------------------------------------------
// API client
// ---------------------------------------------------------------------------

const BASE_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';

const api: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
  headers: {
    Accept: 'application/json',
    'User-Agent': 'GEO-MCP-Server/1.0.0',
  },
  params: {
    tool: 'nanoclaw',
    email: 'geo-mcp@nanoclaw.dev',
    retmode: 'json',
  },
});

// ---------------------------------------------------------------------------
// Method handlers
// ---------------------------------------------------------------------------

async function searchDatasets(args: Record<string, unknown>) {
  const query = args.query as string | undefined;
  if (!query) return err('query is required');

  const limit = (args.limit as number) || 20;

  const res = await api.get('/esearch.fcgi', {
    params: { db: 'gds', term: query, retmax: limit },
  });

  const data = res.data?.esearchresult;
  return txt({
    count: parseInt(data?.count || '0', 10),
    ids: data?.idlist || [],
    query_translation: data?.querytranslation || query,
  });
}

async function getDatasetSummary(args: Record<string, unknown>) {
  const ids = args.ids as string[] | undefined;
  if (!ids || ids.length === 0) return err('ids array is required');

  const res = await api.get('/esummary.fcgi', {
    params: { db: 'gds', id: ids.join(',') },
  });

  const result = res.data?.result;
  if (!result) return err('No results returned');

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

async function searchProfiles(args: Record<string, unknown>) {
  const query = args.query as string | undefined;
  if (!query) return err('query is required');

  const limit = (args.limit as number) || 20;

  const res = await api.get('/esearch.fcgi', {
    params: { db: 'geoprofiles', term: query, retmax: limit },
  });

  const data = res.data?.esearchresult;
  return txt({
    count: parseInt(data?.count || '0', 10),
    ids: data?.idlist || [],
    query_translation: data?.querytranslation || query,
  });
}

async function getSeriesInfo(args: Record<string, unknown>) {
  const accession = args.accession as string | undefined;
  if (!accession) return err('accession is required (e.g., GSE12345)');

  // Search for the GDS entry by accession
  const searchRes = await api.get('/esearch.fcgi', {
    params: { db: 'gds', term: `${accession}[Accession]`, retmax: 10 },
  });

  const ids = searchRes.data?.esearchresult?.idlist || [];
  if (ids.length === 0) return err(`No GDS entries found for accession ${accession}`);

  const summaryRes = await api.get('/esummary.fcgi', {
    params: { db: 'gds', id: ids.join(',') },
  });

  const result = summaryRes.data?.result;
  if (!result) return err('No summary data returned');

  const records = ids
    .filter((id: string) => result[id])
    .map((id: string) => {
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

  return txt({ accession, results: records });
}

async function getSampleInfo(args: Record<string, unknown>) {
  const accession = args.accession as string | undefined;
  if (!accession) return err('accession is required (e.g., GSM12345)');

  const searchRes = await api.get('/esearch.fcgi', {
    params: { db: 'gds', term: `${accession}[Accession]`, retmax: 10 },
  });

  const ids = searchRes.data?.esearchresult?.idlist || [];
  if (ids.length === 0) return err(`No GDS entries found for accession ${accession}`);

  const summaryRes = await api.get('/esummary.fcgi', {
    params: { db: 'gds', id: ids.join(',') },
  });

  const result = summaryRes.data?.result;
  if (!result) return err('No summary data returned');

  const records = ids
    .filter((id: string) => result[id])
    .map((id: string) => {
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

  return txt({ accession, results: records });
}

async function getPlatformInfo(args: Record<string, unknown>) {
  const accession = args.accession as string | undefined;
  if (!accession) return err('accession is required (e.g., GPL570)');

  const searchRes = await api.get('/esearch.fcgi', {
    params: { db: 'gds', term: `${accession}[Accession]`, retmax: 10 },
  });

  const ids = searchRes.data?.esearchresult?.idlist || [];
  if (ids.length === 0) return err(`No GDS entries found for accession ${accession}`);

  const summaryRes = await api.get('/esummary.fcgi', {
    params: { db: 'gds', id: ids.join(',') },
  });

  const result = summaryRes.data?.result;
  if (!result) return err('No summary data returned');

  const records = ids
    .filter((id: string) => result[id])
    .map((id: string) => {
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

  return txt({ accession, results: records });
}

async function searchByGene(args: Record<string, unknown>) {
  const gene = args.gene as string | undefined;
  if (!gene) return err('gene is required');

  const organism = (args.organism as string) || 'Homo sapiens';
  const limit = (args.limit as number) || 20;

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
    query_translation: data?.querytranslation || term,
  });
}

async function getDownloadLinks(args: Record<string, unknown>) {
  const accession = args.accession as string | undefined;
  if (!accession) return err('accession is required (e.g., GSE12345)');

  // Validate GSE accession format
  const match = accession.match(/^GSE(\d+)$/i);
  if (!match) return err('accession must be a GSE ID (e.g., GSE12345)');

  const numericPart = match[1];
  // Build the directory prefix: GSE{nnn}nnn
  // For GSE123456 -> GSE123nnn, for GSE1234 -> GSE1nnn
  const prefix = numericPart.length <= 3
    ? 'GSEnnn'
    : 'GSE' + numericPart.slice(0, numericPart.length - 3) + 'nnn';

  const ftpBase = `ftp://ftp.ncbi.nlm.nih.gov/geo/series/${prefix}/${accession.toUpperCase()}`;

  return txt({
    accession: accession.toUpperCase(),
    ftp_base: ftpBase,
    urls: {
      series_matrix: `${ftpBase}/matrix/`,
      soft_format: `${ftpBase}/soft/`,
      miniml_format: `${ftpBase}/miniml/`,
      supplementary_files: `${ftpBase}/suppl/`,
    },
    note: 'These are constructed FTP URLs based on NCBI GEO naming conventions. Files may include .txt.gz (matrix), .soft.gz (SOFT), .xml.tgz (MINiML), and various supplementary files.',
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
] as const;

const server = new Server(
  { name: 'geo-server', version: '1.0.0' },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'geo_data',
      description:
        'Query the NCBI Gene Expression Omnibus (GEO) for datasets, gene expression profiles, series, samples, and platforms. Search by keywords, gene names, or accession IDs. Choose a method and supply its parameters.',
      inputSchema: {
        type: 'object' as const,
        properties: {
          method: {
            type: 'string',
            enum: METHODS as unknown as string[],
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
            type: 'string',
            description: 'Search query for search_datasets and search_profiles.',
          },
          gene: {
            type: 'string',
            description: 'Gene name for search_by_gene (e.g., BRCA1, TP53).',
          },
          organism: {
            type: 'string',
            description: 'Organism filter for search_by_gene (default: "Homo sapiens").',
          },
          accession: {
            type: 'string',
            description: 'GEO accession ID (GSE, GSM, or GPL) for get_series_info, get_sample_info, get_platform_info, get_download_links.',
          },
          ids: {
            type: 'array',
            items: { type: 'string' },
            description: 'Array of GDS IDs for get_dataset_summary.',
          },
          limit: {
            type: 'integer',
            description: 'Max results to return (default: 20).',
          },
        },
        required: ['method'],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name !== 'geo_data') {
    return err(`Unknown tool: ${request.params.name}`);
  }

  const args = (request.params.arguments ?? {}) as Record<string, unknown>;
  const method = args.method as string;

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
  } catch (e: unknown) {
    const axErr = e as AxiosError;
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
