const babel = {
  babelrc: false,
  configFile: false,
  presets: [
    ['@babel/preset-env', { targets: { node: 'current' } }],
    '@babel/preset-typescript',
    ['@babel/preset-react', { runtime: 'automatic' }],
  ],
};

module.exports = {
  projects: [
    {
      displayName: 'lib',
      rootDir: __dirname,
      testMatch: ['<rootDir>/packages/*/__tests__/**/*.test.[jt]s?(x)'],
      transform: { '^.+\\.[jt]sx?$': ['babel-jest', babel] },
    },
    {
      displayName: 'tools',
      rootDir: __dirname,
      testMatch: ['<rootDir>/tools/**/*.test.js'],
    },
  ],
};
