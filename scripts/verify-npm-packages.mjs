import { readFile } from 'node:fs/promises';

const readPackage = async (path) => JSON.parse(await readFile(path, 'utf8'));
const sdk = await readPackage('packages/sdk/package.json');
const kit = await readPackage('packages/plugin-kit/package.json');
const template = await readPackage('templates/libmork-plugin-template/package.json');

for (const [name, pkg] of [['@libmork/sdk', sdk], ['@libmork/plugin-kit', kit]]) {
  if (pkg.name !== name) throw new Error(`${name}: unexpected package name ${pkg.name}`);
  if (pkg.publishConfig?.access !== 'public') throw new Error(`${name}: npm access must be public`);
  if (pkg.private) throw new Error(`${name}: package must be publishable`);
  if (!pkg.files?.includes('dist') || !pkg.files?.includes('README.md')) {
    throw new Error(`${name}: files must include dist and README.md`);
  }
}

const sdkRange = kit.dependencies?.['@libmork/sdk'];
if (!sdkRange || !/^\^[0-9]+\.[0-9]+\.[0-9]+$/.test(sdkRange)) {
  throw new Error(`plugin-kit must depend on a published SDK semver range; got ${sdkRange}`);
}

for (const dependency of ['@libmork/plugin-kit', '@libmork/sdk']) {
  const range = template.devDependencies?.[dependency];
  if (!range || range.startsWith('workspace:') || range.startsWith('file:')) {
    throw new Error(`template must consume ${dependency} from npm`);
  }
}

console.log(`Package metadata verified: SDK ${sdk.version}, plugin-kit ${kit.version}`);
