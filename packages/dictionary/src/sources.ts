// Pinned inputs of the dictionary pipeline (§6.3). Changing a version means updating its
// URLs and hashes together; the download step refuses any file whose SHA-256 doesn't match,
// so a build is reproducible and a tampered or replaced upstream file is caught.
import { REGION_CODES, type RegionCode } from '@palabreo/shared';

/** RLA-ES release (https://github.com/sbosio/rla-es/releases). */
export const RLA_ES_VERSION = 'v2.9';

/**
 * SHA-256 of each country's `.xpi` (a zip with `dictionaries/es-XX.dic` and `.aff`).
 * RLA-ES also publishes es_GQ and es_PH, which Palabreo doesn't use (§6.2).
 */
const RLA_ES_SHA256: Record<RegionCode, string> = {
  es_ES: '49157e6094f70d1c136efa0843c304e4977307c1e0b2b2716f480399fb8385ef',
  es_AR: '06a173f7ebe05e2fc1425268bbff39ed2453600f8b2e1677c680d707aff04716',
  es_BO: '4a7815aff28b5e77130f3ebafaae7932c3f7a0df978e0168bb4e4e56cba97557',
  es_CL: 'e3db56cd0fad869882097a6146e2e7cfbe6433d956a2f818217453fd5d285b76',
  es_CO: 'da69d889e0b856c545b7d0195109022c79dde22a43db8c5720d468f4cc005ecf',
  es_CR: '53554779834d10fa3028888c096ed24be72055a0f7287a98e863101cc4c58e37',
  es_CU: 'ac5dd4d9f09cecd4189e4d531dda4ba6d344e7b8a16937c3532fd4da2c75589b',
  es_DO: '2c0a0f6c5a8ffbece0e5352b392674f9b275bb05d181cccdc1fe8f77315ff0e7',
  es_EC: 'e313b65dadc2a832e2d30c9ad2fc499d81553b2339969873d2b61c47b5d3714b',
  es_GT: '9ae52099f27ddf90fd00e6de9711d0726fc1da751bf2f6eeb58f0d262056f33f',
  es_HN: '1f0eb73dd551f124097fdc8f80c284c9a16a5cee0edd62a2e786241bb722c22a',
  es_MX: 'c77ea2f40358d2a30f2acf72f78f8f0628c2e47ad2cb5f41bb4601fefccbe22e',
  es_NI: '36fb3c243fcb02899386955f5898cbedba6403eda597b0366f7a6db0ca6c8607',
  es_PA: 'd3ab19f98673a7a8b06f39066b1456830b3b956072c854d08b0118cb56ffa824',
  es_PE: '22bd7dec70d595e5fe7d64335033ed603192ce8485c05be94b04e8b22e0888dd',
  es_PR: '961b7eedab48d63f7fbe81d789c6c0508f65e7413f8e7bbcdc8e634af0ed4022',
  es_PY: 'e93b73ea88df8b8ad173009cf22c130928210d17bd7032a67cd92954bc4dbbd7',
  es_SV: 'a8426209fdc45d1274f765fc3f887df59353fff3afdd46f29e8150fae7b1e3c2',
  es_US: '609e17637d68f6fa5c7059656a10833ea2381c9a784d8556e95030b7d336b358',
  es_UY: '88a8924aa0d7bc1cb353b0e4bd73da5076458ecb5c082cc8ff37b9f5f59eeaba',
  es_VE: '3bc28707f7cf1246251765d78e5f1438cd41596bd4f087c11714a8825465bb25',
};

export type RlaEsSource = {
  region: RegionCode;
  url: string;
  sha256: string;
  /** Paths of the Hunspell files inside the `.xpi`. */
  dicEntry: string;
  affEntry: string;
};

export const RLA_ES_SOURCES: readonly RlaEsSource[] = REGION_CODES.map((region) => {
  const hyphenated = region.replace('_', '-');
  return {
    region,
    url: `https://github.com/sbosio/rla-es/releases/download/${RLA_ES_VERSION}/${region}.xpi`,
    sha256: RLA_ES_SHA256[region],
    dicEntry: `dictionaries/${hyphenated}.dic`,
    affEntry: `dictionaries/${hyphenated}.aff`,
  };
});

/**
 * FrequencyWords, Spanish, full list ("word count" per line), from OpenSubtitles 2018.
 * Pinned to a commit; data under CC-BY-SA 4.0 (credits in NOTICE and the README).
 */
export const FREQUENCY_WORDS_COMMIT = '525f9b560de45753a5ea01069454e72e9aa541c6';

export const FREQUENCY_WORDS_SOURCE = {
  url: `https://raw.githubusercontent.com/hermitdave/FrequencyWords/${FREQUENCY_WORDS_COMMIT}/content/2018/es/es_full.txt`,
  sha256: 'b4794c425f3500c21a0ff9367175e36795a978c928a36670e9ad6ae206fb7728',
} as const;
