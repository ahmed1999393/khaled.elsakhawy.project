/**
 * Generates .htaccess inside dist-web-tv/ so customers on LG webOS / Samsung Tizen
 * web browsers can open the app immediately in fullscreen from cPanel (e.g., https://tv.ar-stream-player.com).
 */
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve(process.cwd(), 'dist-web-tv');
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

const htaccess = `# AR TV Player — Web TV Browser Edition (.htaccess)
DirectoryIndex index.html
Options -Indexes

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTPS} !=on
  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
</IfModule>

<IfModule mod_headers.c>
  Header set Cache-Control "no-cache, must-revalidate" "expr=%{REQUEST_URI} =~ m#index\\.html$#"
  Header set X-Content-Type-Options "nosniff"
</IfModule>

AddType application/javascript .js
AddType text/css .css
AddType image/png .png
`;

fs.writeFileSync(path.join(outDir, '.htaccess'), htaccess, 'utf8');
console.log('✅ Web TV cPanel bundle ready in dist-web-tv/ with .htaccess');
