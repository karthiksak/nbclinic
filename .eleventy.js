export default function(eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "_assets_dist": "assets" });
  eleventyConfig.addPassthroughCopy({
    "node_modules/@fortawesome/fontawesome-free/css/all.min.css": "vendor/fontawesome/css/all.min.css",
    "node_modules/@fortawesome/fontawesome-free/webfonts": "vendor/fontawesome/webfonts"
  });
  eleventyConfig.addPassthroughCopy("src/style.css");
  eleventyConfig.addPassthroughCopy("src/android-ui.css");
  eleventyConfig.addPassthroughCopy("src/script.js");
  eleventyConfig.addPassthroughCopy("src/mobile-bridge.js");
  eleventyConfig.addPassthroughCopy("src/android-shell.js");
  eleventyConfig.addPassthroughCopy("src/clinical-suite.js");
  eleventyConfig.addPassthroughCopy("src/tracker-clinical-features.js");
  eleventyConfig.addPassthroughCopy("src/diet-plans.js");
  eleventyConfig.addPassthroughCopy("src/qrcode.js");
  eleventyConfig.addPassthroughCopy("src/medicines-tracker.js");
  eleventyConfig.addPassthroughCopy("src/images");
  eleventyConfig.addPassthroughCopy("src/admin");
  eleventyConfig.addPassthroughCopy("src/robots.txt");
  eleventyConfig.addPassthroughCopy("src/sitemap.xml");
  eleventyConfig.addPassthroughCopy("src/site.webmanifest");

  return {
    dir: {
      input: "src",
      output: "_site",
      data: "_data"
    }
  };
};
