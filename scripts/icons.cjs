// macOS: node scripts/icons.cjs /path/to/Assets.xcassets/AppIcon.appiconset/AppIcon.png
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const { readFileSync, writeFileSync, mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')

const source = process.argv[2]
if (!source) throw new Error('VOKU AppIcon.png 원본 경로를 지정하세요.')
const info = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', '-g', 'hasAlpha', source], { encoding: 'utf8' })
if (!info.includes('pixelWidth: 1024') || !info.includes('pixelHeight: 1024') || !info.includes('hasAlpha: no')) {
  throw new Error('투명도가 없는 1024 × 1024 아이콘을 사용하세요.')
}
const out = join(__dirname, '..', 'public')
const temp = mkdtempSync(join(tmpdir(), 'voku-icons-'))
try {
  for (const size of [180, 192, 512, 96]) {
    const name = size === 180 ? 'voku-apple-touch-icon.png' : `voku-icon-${size}.png`
    execFileSync('sips', ['-Z', String(size), '-s', 'format', 'png', source, '--out', join(temp, name)])
    const png = readFileSync(join(temp, name))
    if (size === 96) {
      writeFileSync(join(out, 'voku-favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><image width="96" height="96" href="data:image/png;base64,${png.toString('base64')}"/></svg>\n`)
    } else writeFileSync(join(out, name), png)
  }
} finally {
  rmSync(temp, { recursive: true })
}
