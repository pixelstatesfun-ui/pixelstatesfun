import path from 'node:path';
import webpack from 'webpack';

const rootDir = path.resolve(import.meta.dirname, '..');

const config = {
  mode: 'development',
  devtool: false,
  entry: path.join(rootDir, 'preview-tmp', 'entry.jsx'),
  output: {
    path: path.join(rootDir, 'preview-tmp'),
    filename: 'bundle.js',
    chunkFilename: '[name].chunk.js',
    publicPath: '/preview/',
  },
  resolve: {
    extensions: ['.js', '.jsx', '.json'],
    alias: {
      react: 'preact/compat',
      'react-dom': 'preact/compat',
      [path.join(rootDir, 'src', 'ui', 'templateLoader.js')]: path.join(rootDir, 'preview-tmp', 'mock-templateLoader.js'),
      [path.join(rootDir, 'src', 'ui', 'templateLoader')]: path.join(rootDir, 'preview-tmp', 'mock-templateLoader.js'),
      [path.join(rootDir, 'src', 'utils', 'markdown', 'MarkdownParser.js')]: path.join(rootDir, 'preview-tmp', 'mock-markdownParser.js'),
    },
  },
  plugins: [
    new webpack.ProvidePlugin({
      React: 'preact/compat',
    }),
    new webpack.DefinePlugin({
      'process.env.BROWSER': JSON.stringify(true),
      'process.env.NODE_ENV': JSON.stringify('development'),
      'process.env': JSON.stringify({ BROWSER: true, NODE_ENV: 'development' }),
    }),
  ],
  module: {
    rules: [
      {
        test: /\.jsx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            babelrc: false,
            configFile: false,
            presets: [
              ['@babel/preset-env', { targets: { browsers: ['last 2 chrome versions'] } }],
            ],
            plugins: [
              ['@babel/plugin-transform-react-jsx', {
                runtime: 'automatic',
                importSource: 'preact',
              }],
              ['ttag', {
                resolve: {
                  translations: path.join(rootDir, 'i18n', 'tr.po'),
                },
              }],
            ],
          },
        },
      },
      {
        test: /\.svg$/,
        use: [
          {
            loader: '@svgr/webpack',
            options: {
              jsxRuntime: 'automatic',
            },
          },
        ],
      },
    ],
  },
};

webpack(config, (err, stats) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  if (stats.hasErrors()) {
    console.error(stats.toString('errors-only'));
    process.exit(1);
  }
  console.log('Preview bundle built cleanly:', stats.toString({ colors: false, assets: true, chunks: false, modules: false }));
});
