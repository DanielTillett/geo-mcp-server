import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'test', version: '1' });
before(async () => {
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: ['--import', './fixtures/api.js', 'build/index.js'],
  }));
  const { tools } = await client.listTools();
  assert.ok(tools.some(tool => tool.name === 'geo_data'));
});
after(() => client.close());

async function call(method, args) {
  const result = await client.callTool({ name: 'geo_data', arguments: { method, ...args } });
  const text = result.content[0].text;
  if (result.isError) throw new Error(text);
  return JSON.parse(text);
}

test('rejects incomplete summaries and non-JSON searches', async () => {
  await assert.rejects(call('get_dataset_summary', { ids: ['10'] }), /incomplete/);
  await assert.rejects(call('search_datasets', { query: 'bad' }), /Invalid NCBI/);
  assert.deepEqual((await call('search_datasets', { query: 'ok' })).ids, ['10']);
});

test('validates accession types and builds canonical HTTPS paths', async () => {
  await assert.rejects(call('get_sample_info', { accession: 'GSE100' }), /GSM/);
  const result = await call('get_download_links', { accession: 'gse12345' });
  assert.equal(result.ftp_base, 'https://ftp.ncbi.nlm.nih.gov/geo/series/GSE12nnn/GSE12345');
});

test('distinguishes invalid fields, unmatched phrases and incomplete pages', async () => {
  const search = (query, args) => call('search_datasets', { query, ...args });
  for (const count of [0, 1]) {
    await assert.rejects(search('field-' + count), /complete search term/);
    const page = await search('phrase-' + count);
    assert.equal(page.ids.length, count);
    assert.deepEqual(page.unmatched_phrases, ['unmatched']);
  }
  await assert.rejects(search('short'), /Incomplete NCBI/);
});
