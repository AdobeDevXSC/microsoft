import {
  createAcoClient, DATASETS, readData, sendInBatches,
} from './utils.js';

const client = createAcoClient();

// Deletes only the entities defined in ./data, in reverse dependency order.
const steps = [...DATASETS].reverse().flatMap((dir) => [
  [`Prices ${dir}`, readData(`${dir}/prices.json`).map(({ sku, priceBookId }) => ({ sku, priceBookId })), (b) => client.deletePrices(b)],
  [`Price books ${dir}`, readData(`${dir}/pricebooks.json`).map(({ priceBookId }) => ({ priceBookId })), (b) => client.deletePriceBooks(b)],
  [`Products ${dir}`, readData(`${dir}/products.json`).map(({ sku, source }) => ({ sku, source })), (b) => client.deleteProducts(b)],
  [`Categories ${dir}`, readData(`${dir}/categories.json`).map(({ slug, source }) => ({ slug, source })), (b) => client.deleteCategories(b)],
  [`Metadata ${dir}`, readData(`${dir}/metadata.json`).map(({ code, source }) => ({ code, source })), (b) => client.deleteProductMetadata(b)],
]);

const ok = await steps.reduce(async (prev, [label, items, send]) => {
  const prevOk = await prev;
  return (await sendInBatches(label, items, send)) && prevOk;
}, Promise.resolve(true));
process.exitCode = ok ? 0 : 1;
