/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts', '**/__tests__/**/*.test.tsx'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  preset: 'ts-jest',
  transform: {
    '^.+\\.m?[tj]sx?$': ['ts-jest', { tsconfig: { module: 'commonjs' } }],
  },
  testPathIgnorePatterns: ['/node_modules/', '/.next/'],
  collectCoverageFrom: [
    'middleware.ts',
    'app/api/**/*.ts',
    'lib/**/*.ts',
    '!lib/types.ts',
    '!lib/mock-data.ts',
    '!lib/supabase.ts',
    '!lib/supabase/*.ts',
  ],
  coverageThreshold: {
    global: {
      statements: 55,
      branches: 35,
      functions: 50,
      lines: 55,
    },
    './middleware.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
  },
};
