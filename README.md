# GEO MCP server

Search the Gene Expression Omnibus for studies, samples and dataset metadata.

Keep the accession with the result. Set `NCBI_EMAIL` if you want to identify your E-utilities requests.

## Connect a client

Use Node.js 26 or later. Run these commands in the repository directory.

```sh
npm ci
npm test
```

Replace `/absolute/path/to` with the directory that contains your checkout. Add this entry to your client’s Model Context Protocol (MCP) configuration. The client starts the server over standard input and output.

```json
{
  "mcpServers": {
    "geo": {
      "command": "node",
      "args": [
        "/absolute/path/to/geo-mcp-server/build/index.js"
      ]
    }
  }
}
```

## Try a request

Select `geo_data` in your MCP client. Pass this JSON as the tool arguments.

```json
{
  "method": "search_datasets",
  "query": "migraine",
  "limit": 1
}
```

## Use with BioClaw

Set `GEO_MCP_SERVER_PATH` in BioClaw’s `.env` to the absolute path of this checkout. Run `npm run test:genomics` from BioClaw to check the [whole suite](https://github.com/DanielTillett/bioclaw/blob/main/docs/servers.md). Prepare the other servers in the suite first.

## Operation reference

The server exposes 1 tool and 8 operations.

### `geo_data`

Pass one of these values in `method`. Use `tools/list` to check the input schema. Each row shows the other fields in one example request. A dash means the example used only `method`.

| Method | Example fields |
| --- | --- |
| `search_datasets` | `query`, `limit` |
| `get_dataset_summary` | `ids` |
| `search_profiles` | `query`, `limit` |
| `get_series_info` | `accession` |
| `get_sample_info` | `accession` |
| `get_platform_info` | `accession` |
| `search_by_gene` | `gene`, `limit` |
| `get_download_links` | `accession` |

## Reading the results

GEO dataset summaries require numeric UIDs from a search. Series, platform and sample lookups accept the corresponding GSE, GPL and GSM accessions. You can set `NCBI_EMAIL` as your E-utilities contact.
