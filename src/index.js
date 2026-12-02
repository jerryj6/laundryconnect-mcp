#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { LaundryApi } from './api.js';
import { createServer } from './mcp.js';
await createServer(new LaundryApi()).connect(new StdioServerTransport());
