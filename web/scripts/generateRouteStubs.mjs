import fs from 'node:fs'
import path from 'node:path'

const distDir = path.resolve(process.cwd(), 'dist')
const portfolioSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/data/portfolio.ts'), 'utf8')
const blogSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/data/blog.ts'), 'utf8')
const overridesPath = path.resolve(process.cwd(), 'src/data/overrides.json')
const overrides = fs.existsSync(overridesPath)
  ? JSON.parse(fs.readFileSync(overridesPath, 'utf8'))
  : {}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function extractProjectEntries(src) {
  const start = src.indexOf('export const PROJECTS')
  const end = src.indexOf('export const EXPERIENCES')
  const slice = start >= 0 && end > start ? src.slice(start, end) : src
  const results = []
  const re =
    /id:\s*'([^']+)',\s*\n\s*code:\s*'PRJ-[^']+',\s*\n\s*title:\s*'([^']+)',[\s\S]*?summary:\s*(?:\n\s*)?'([^']+)'/g
  let match
  while ((match = re.exec(slice)) !== null) {
    results.push({ id: match[1], title: match[2], description: match[3] })
  }
  return results
}

function extractBlogEntries(src) {
  const results = []
  const re =
    /slug:\s*'([^']+)',\s*\n\s*code:\s*'[^']+',\s*\n\s*title:\s*'([^']+)',[\s\S]*?excerpt:\s*(?:\n\s*)?'([^']+)'/g
  let match
  while ((match = re.exec(src)) !== null) {
    results.push({ id: match[1], title: match[2], description: match[3] })
  }
  return results
}

function buildStubHtml({ title, description, hashRoute, canonicalUrl }) {
  const safeTitle = escapeHtml(title)
  const safeDesc = escapeHtml(description)
  const safeCanonical = escapeHtml(canonicalUrl)
  const safeHash = escapeHtml(hashRoute)

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    <meta property="og:type" content="article" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDesc}" />
    <meta property="og:url" content="${safeCanonical}" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <link rel="canonical" href="${safeCanonical}" />
    <script>
      window.location.replace('/#${safeHash}');
    </script>
  </head>
  <body>
    <noscript>
      <p><a href="/#${safeHash}">${safeTitle}</a></p>
    </noscript>
  </body>
</html>
`
}

const SITE_BASE = 'https://nidnasser-abdelmajid.github.io'

const projects = Array.isArray(overrides.projects)
  ? overrides.projects.map((p) => ({ id: p.id, title: p.title, description: p.summary }))
  : extractProjectEntries(portfolioSrc)

const posts = Array.isArray(overrides.blogPosts)
  ? overrides.blogPosts.map((b) => ({ id: b.slug, title: b.title, description: b.excerpt }))
  : extractBlogEntries(blogSrc)

let count = 0

for (const proj of projects) {
  const outDir = path.join(distDir, 'projects', proj.id)
  fs.mkdirSync(outDir, { recursive: true })
  const html = buildStubHtml({
    title: `${proj.title} | Abdelmajid NIDNASSER`,
    description: proj.description,
    hashRoute: `/projects/${proj.id}`,
    canonicalUrl: `${SITE_BASE}/projects/${proj.id}/`,
  })
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8')
  count++
}

for (const post of posts) {
  const outDir = path.join(distDir, 'blog', post.id)
  fs.mkdirSync(outDir, { recursive: true })
  const html = buildStubHtml({
    title: `${post.title} | Abdelmajid NIDNASSER`,
    description: post.description,
    hashRoute: `/blog/${post.id}`,
    canonicalUrl: `${SITE_BASE}/blog/${post.id}/`,
  })
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8')
  count++
}

console.log(`Generated ${count} social-preview HTML stubs (${projects.length} projects, ${posts.length} blog posts).`)
