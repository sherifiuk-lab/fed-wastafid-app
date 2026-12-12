import cascadeLayers from '@csstools/postcss-cascade-layers';

// Tailwind v4 puts every style inside CSS cascade layers (@layer). Browsers without them
// (Chrome / Android WebView < 99, iOS Safari < 15.4, Samsung Internet < 18) drop all of it and
// members see an unstyled page. This rewrites the layers into plain rules with the same order.
export default {
  plugins: [cascadeLayers()],
};
