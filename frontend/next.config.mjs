import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
    // Prefer this app’s lockfile when a parent directory also has package-lock.json (quiets Playwright/dev noise).
    outputFileTracingRoot: join(__dirname),

    transpilePackages: ['recharts', 'react-smooth'],

    poweredByHeader: false,

    async headers() {
        return [
            {
                source: '/:path*',
                headers: [
                    { key: 'X-Content-Type-Options', value: 'nosniff' },
                    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                    { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
                ],
            },
            {
                // Everything except the web-to-lead widget (/w/<form>), which client websites load in an iframe.
                source: '/:path((?!w/|w$).*)',
                headers: [
                    { key: 'X-Frame-Options', value: 'DENY' },
                    { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
                ],
            },
        ];
    },

    async rewrites() {
        const backend = process.env.BACKEND_URL || 'http://127.0.0.1:8000';
        return [
            {
                source: '/api/:path*',
                destination: `${backend}/api/:path*`,
            },
        ];
    },
};

export default nextConfig;
