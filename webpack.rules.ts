import type { ModuleOptions, RuleSetRule } from 'webpack';

const typescriptRule: RuleSetRule = {
  test: /\.tsx?$/,
  exclude: /(node_modules|\.webpack)/,
  use: {
    loader: 'ts-loader',
    options: {
      transpileOnly: true,
    },
  },
};

const nativeRules: RuleSetRule[] = [
  // Support for native Node modules.
  {
    test: /native_modules[/\\].+\.node$/,
    use: 'node-loader',
  },
  {
    test: /[/\\]node_modules[/\\].+\.(m?js|node)$/,
    parser: { amd: false },
    use: {
      loader: '@vercel/webpack-asset-relocator-loader',
      options: {
        outputAssetBase: 'native_modules',
      },
    },
  },
];

export const rules: Required<ModuleOptions>['rules'] = [
  ...nativeRules,
  typescriptRule,
];

// The renderer runs in a web context without Node.js integration. It must not
// receive the native-module rules, which emit a runtime that references
// __dirname and other Node globals.
export const rendererRules: Required<ModuleOptions>['rules'] = [typescriptRule];
