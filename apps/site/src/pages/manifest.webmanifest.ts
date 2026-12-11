import type { APIRoute } from 'astro';
import { site } from '../lib/snapshot.ts';

export const GET: APIRoute = () =>
	new Response(
		JSON.stringify({
			name: site.title,
			short_name: site.title,
			description: site.description,
			lang: 'zh-CN',
			start_url: '/',
			display: 'minimal-ui',
			background_color: '#edf0ec',
			theme_color: '#edf0ec',
			icons: [{ src: '/favicon.png', sizes: '192x192', type: 'image/png' }],
		}),
		{ headers: { 'Content-Type': 'application/manifest+json' } },
	);
