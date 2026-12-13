# Yaprak - Python olmayan Windows bilgisayarlar icin kucuk yerel sunucu (PowerShell).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$types = @{ '.html'='text/html; charset=utf-8'; '.css'='text/css'; '.js'='text/javascript'; '.mjs'='text/javascript';
  '.json'='application/json'; '.wasm'='application/wasm'; '.onnx'='application/octet-stream'; '.svg'='image/svg+xml';
  '.png'='image/png'; '.jpg'='image/jpeg'; '.ico'='image/x-icon'; '.py'='text/plain'; '.txt'='text/plain; charset=utf-8'; '.md'='text/plain; charset=utf-8' }
$port = 8765
$listener = $null
for ($i = 0; $i -lt 30; $i++) {
  try { $listener = New-Object System.Net.HttpListener; $listener.Prefixes.Add("http://localhost:$port/"); $listener.Start(); break }
  catch { $port++; $listener = $null }
}
if (-not $listener) { Write-Host 'Sunucu baslatilamadi.'; Read-Host 'Kapatmak icin Enter'; exit 1 }
$url = "http://localhost:$port/"
Write-Host "Yaprak calisiyor: $url"
Write-Host 'Kapatmak icin bu pencereyi kapatin.'
Start-Process $url
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
    if ($path -eq '') { $path = 'index.html' }
    $file = [System.IO.Path]::GetFullPath((Join-Path $root $path))
    if (-not $file.StartsWith($root) -or -not (Test-Path $file -PathType Leaf)) { $res.StatusCode = 404; $res.Close(); continue }
    $ext = [System.IO.Path]::GetExtension($file).ToLower()
    $res.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
    $res.Headers.Add('Cross-Origin-Opener-Policy', 'same-origin')
    $res.Headers.Add('Cross-Origin-Embedder-Policy', 'require-corp')
    $res.Headers.Add('Cross-Origin-Resource-Policy', 'same-origin')
    $res.Headers.Add('Cache-Control', 'no-cache')
    $bytes = [System.IO.File]::ReadAllBytes($file)
    $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
  } catch { try { $res.StatusCode = 500 } catch {} }
  finally { try { $res.Close() } catch {} }
}
