const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch(); const p = await b.newPage()
  for (const [n, s] of [['icon-192.png',192],['icon-512.png',512],['apple-touch-icon.png',180]]) {
    await p.setViewportSize({ width: s, height: s })
    await p.setContent(`<body style="margin:0"><div style="width:${s}px;height:${s}px;background:#0a0a0a;color:#fff;display:flex;align-items:center;justify-content:center;font:700 ${s*0.42}px -apple-system,sans-serif">Aa</div></body>`)
    await p.screenshot({ path: 'public/' + n })
  }
  await b.close()
})()
