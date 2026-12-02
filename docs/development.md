# Development

[Back to README](../README.md)

Use Node.js 22 or newer. `npm ci --ignore-scripts` installs the locked dependencies; `npm run check` runs the automated suite. Tests use mocked upstream responses and test HTTP authorization and MCP registration. Live upstream smoke checks are separate because they depend on third-party service availability.

`src/api.js` handles discovery, caching, school unlock, and response normalization. `src/mcp.js` defines the tools shared by `src/index.js` (stdio) and `src/server.js` (HTTP). Keep stdout free of logs for stdio clients. Never log or return school codes or session cookies. Use bounded requests and preserve missing fields as unknown.

The collector database and analytics code are not dependencies. Changes to best-time recommendations require separate coverage and out-of-sample validation.
