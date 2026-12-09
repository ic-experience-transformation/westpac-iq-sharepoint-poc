module.exports = {
  root: true,
  extends: 'airbnb-base',
  env: {
    browser: true,
  },
  parser: '@babel/eslint-parser',
  parserOptions: {
    allowImportExportEverywhere: true,
    sourceType: 'module',
    requireConfigFile: false,
  },
  rules: {
    'import/extensions': ['error', { js: 'always' }], // require js file extensions in imports
    'linebreak-style': ['error', 'unix'], // enforce unix linebreaks
    'no-param-reassign': [2, { props: false }], // allow modifying properties of param
  },
  overrides: [
    {
      // Node code: the document generator and the article service. Not served to browsers.
      files: ['service/**/*.mjs', 'content/**/*.mjs'],
      env: { browser: false, node: true, es2021: true },
      rules: {
        'import/extensions': ['error', 'ignorePackages', { js: 'always', mjs: 'always' }],
        // service/ has its own package.json and imports the shared content/lib on purpose.
        'import/no-relative-packages': 'off',
        // eslint-plugin-import's resolver cannot read package "exports" maps; the MCP SDK has one.
        'import/no-unresolved': ['error', { ignore: ['^@modelcontextprotocol/sdk/'] }],
        // The root package.json holds shared tooling as devDependencies; these scripts import it.
        'import/no-extraneous-dependencies': ['error', { devDependencies: true }],
        // The repo uses named exports throughout (word.mjs, article-page.mjs), even for one export.
        'import/prefer-default-export': 'off',
        // for...of reads better than reduce chains when walking a short list of files or folders;
        // await inside such a loop stays an error and needs a comment saying why it is sequential.
        'no-restricted-syntax': ['error', 'ForInStatement', 'LabeledStatement', 'WithStatement'],
      },
    },
  ],
};
