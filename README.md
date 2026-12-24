# GEO MCP server

GEO dataset summaries require numeric UIDs from a search. Series, platform and sample lookups accept the corresponding GSE, GPL and GSM accessions. You can set `NCBI_EMAIL` as your E-utilities contact.

## Local checks

Use Node.js 26 or later. Run `npm ci` and `npm test` to build the server and run offline tests over MCP stdio. Run `npm start` to start the server.
