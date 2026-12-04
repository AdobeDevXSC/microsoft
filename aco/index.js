import {
  createAcoClient, DATASETS, readData, sendInBatches,
} from './utils.js';

const client = createAcoClient();

// Order matters: metadata before products, price books before prices.
const steps = DATASETS.flatMap((dir) => [
  [`Metadata ${dir}`, `${dir}/metadata.json`, (b) => client.createProductMetadata(b)],
  [`Categories ${dir}`, `${dir}/categories.json`, (b) => client.createCategories(b)],
  [`Products ${dir}`, `${dir}/products.json`, (b) => client.createProducts(b)],
  [`Price books ${dir}`, `${dir}/pricebooks.json`, (b) => client.createPriceBooks(b)],
  [`Prices ${dir}`, `${dir}/prices.json`, (b) => client.createPrices(b)],
]);

// Run steps sequentially; keep going after a failure but exit non-zero.
const ok = await steps.reduce(async (prev, [label, file, send]) => {
  const prevOk = await prev;
  return (await sendInBatches(label, readData(file), send)) && prevOk;
}, Promise.resolve(true));
process.exitCode = ok ? 0 : 1;
