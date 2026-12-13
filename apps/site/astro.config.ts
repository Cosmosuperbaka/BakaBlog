import { defineConfig } from 'astro/config';

export default defineConfig({
	site: process.env.SITE_URL || 'https://example.com',
	publicDir: './.cache/public',
	trailingSlash: 'always',
	output: 'static',
});
