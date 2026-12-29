/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  async redirects() {
    return [{
      source: '/personal/quiz/:quizId/results',
      destination: '/results/:quizId',
      permanent: false,
    }];
  },
  reactCompiler: true,
};

export default nextConfig;
