import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { Readable } from 'node:stream'
import { handleProxyRequest } from './edge-functions/e/[[default]].js'

function proxyMiddleware() {
  const handler = (server) => {
    const mount = (prefix) => {
      server.middlewares.use(prefix, async (req, res) => {
        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, OPTIONS')
          res.setHeader('Access-Control-Allow-Headers', '*')
          res.end()
          return
        }
        try {
          const segment = String(req.url || '').replace(/^\/+/, '')
          const targetRaw = decodeURIComponent(segment.split('?')[0])
          const chunks = []
          if (!['GET', 'HEAD'].includes(req.method)) {
            for await (const chunk of req) chunks.push(chunk)
          }
          const incomingUrl = `http://${req.headers.host || '127.0.0.1'}${req.originalUrl || req.url}`
          const response = await handleProxyRequest({
            targetRaw,
            method: req.method || 'GET',
            headers: req.headers,
            body: chunks.length ? Buffer.concat(chunks) : null,
            incomingUrl: targetRaw.includes('?') ? '' : incomingUrl,
          })
          res.statusCode = response.status
          response.headers.forEach((value, key) => {
            if (key.toLowerCase() === 'content-length' && response.body) return
            res.setHeader(key, value)
          })
          // 二进制流保留 Content-Length（支持 206 Range），文本响应由 Node 自动分块
          const cl = response.headers.get('content-length')
          if (cl) res.setHeader('Content-Length', cl)
          if (req.method === 'HEAD' || !response.body) {
            res.end()
            return
          }
          const stream = Readable.fromWeb(response.body)
          stream.on('error', () => res.destroy())
          stream.pipe(res)
        } catch (error) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.end(JSON.stringify({ error: error?.message || '代理请求失败' }))
        }
      })
    }
    mount('/proxy')
    mount('/e')
  }
  return {
    name: 'starmus-proxy-middleware',
    configureServer: handler,
    configurePreviewServer: handler,
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const port = Number(env.DEV_PORT) || 5174
  return {
    base: env.BASE || '/',
    plugins: [vue(), proxyMiddleware()],
    server: {
      host: '0.0.0.0',
      port,
      allowedHosts: true,
    },
    preview: {
      host: '0.0.0.0',
      port,
      allowedHosts: true,
    },
  }
})
