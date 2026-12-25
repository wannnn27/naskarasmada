if (process.env.SIPENA_TEST_DB !== '1' || !process.env.DATABASE_URL)
  throw new Error('Gunakan DATABASE_URL terisolasi dan SIPENA_TEST_DB=1');
/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: 'test/.*\\.e2e-spec\\.ts$',
  transformIgnorePatterns: ['/node_modules/(?!(@neon/|jose/))'],
  transform: {
    '^.+\\.js$': [
      'ts-jest',
      { isolatedModules: true, tsconfig: { allowJs: true, module: 'CommonJS', target: 'ES2022' } },
    ],
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
  },
  testEnvironment: 'node',
  testTimeout: 120000,
};
