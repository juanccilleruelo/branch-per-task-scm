import type { Configuration } from 'webpack';

import { rendererRules } from './webpack.rules';
import { plugins } from './webpack.plugins';

const cssRule = {
  test: /\.css$/,
  use: [{ loader: 'style-loader' }, { loader: 'css-loader' }],
};

export const rendererConfig: Configuration = {
  // The renderer has a strict CSP that does not allow eval. Avoid webpack's
  // eval-based development source map so development and production use the
  // same script-execution rules.
  devtool: 'source-map',
  module: {
    rules: [...rendererRules, cssRule],
  },
  plugins,
  resolve: {
    extensions: ['.js', '.ts', '.jsx', '.tsx', '.css'],
  },
};
