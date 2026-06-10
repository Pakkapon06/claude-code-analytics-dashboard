import { defineConfig } from 'vite'
import { loadClaudeData, CLAUDE_DIR } from './server/reader.js'

/** Vite plugin that exposes ~/.claude data via a local-only API route */
const claudeApiPlugin = {
  name: 'claude-api',
  configureServer(server) {
    server.middlewares.use('/api/claude-data', async (req, res) => {
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Cache-Control', 'no-store')
      try {
        const data = await loadClaudeData()
        res.end(JSON.stringify(data))
      } catch (err) {
        res.statusCode = 503
        res.end(JSON.stringify({
          error: err.message,
          claudeDir: CLAUDE_DIR,
          hint: 'Make sure Claude Code has been used at least once so ~/.claude/projects/ exists.'
        }))
      }
    })
  }
}

export default defineConfig({
  plugins: [claudeApiPlugin],

  server: {
    host: true,
    port: parseInt(process.env.PORT || '3000')
  },

  preview: {
    host: true,
    port: 4173
  }
})
