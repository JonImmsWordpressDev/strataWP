/**
 * The PHP that clears the database copies bake captured: the only code in bake's workflow that
 * writes to a site. Template, part and synced pattern posts go to the trash with
 * `wp_trash_post`; the Global Styles record is reset with `wp_update_post` to what "Reset
 * styles" saves. Nothing else is written.
 *
 * Synced patterns (`wp_block`) have no theme term: one is looked up by slug among all published
 * patterns, must still be synced, and is cleared after every other candidate, only when no post
 * outside the trash (revisions and auto-drafts aside) still uses it through a `core/block` ref.
 *
 * The PHP resolves each post itself, like the reader: the published posts of the type (and the
 * slug), keeping only those whose `wp_theme` term names include the theme (never a tax_query,
 * which WP_Query drops for a query by slug); exactly one must remain, and for styles the theme's
 * newest record is taken. It then checks the type, the theme term, that `post_modified_gmt` still
 * equals what the check read and that the sha256 of `post_content` still equals the hash of the
 * content the check read. Any mismatch is reported in `failed` and the post is left alone.
 *
 * All input reaches the PHP as one JSON literal, built after the TypeScript checks below and
 * checked again in PHP. Compatible with PHP 8.1 and WordPress 6.7+.
 */

import { BakeError } from './errors'
import { phpMarker } from './wp-exec'
import { themeFilePath } from './write'

export const CLEAR_START_MARKER = '<<<STRATAWP-CLEAR>>>'
export const CLEAR_END_MARKER = '<<<END-STRATAWP-CLEAR>>>'

/** What the Site Editor's "Reset styles" saves, and what the styles reset writes. */
export const STYLES_RESET_CONTENT = '{"version":3,"isGlobalStylesUserThemeJSON":true}'

export type ClearPostType = 'wp_template' | 'wp_template_part' | 'wp_global_styles' | 'wp_block'

export interface ClearCandidate {
  key: string // 'template:<slug>' | 'part:<slug>' | 'pattern:<slug>' | 'styles'
  type: ClearPostType
  /** The post_name of a template, part or synced pattern; null for the styles record. */
  slug: string | null
  /** The post_modified_gmt the check read, as the reader prints it ('' for a zero date). */
  modifiedGmt: string
  /** sha256 (lowercase hex) of the raw post_content the check read, not normalised. */
  contentHash: string
  title: string
}

const THEME_SLUG = /^[A-Za-z0-9._-]+$/ // the reader's rule
const MODIFIED = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)?$/
const CONTENT_HASH = /^[0-9a-f]{64}$/

function invalid(candidate: ClearCandidate, problem: string): BakeError {
  return new BakeError(`Refusing to clear "${String(candidate.key)}": ${problem}.`)
}

function checkCandidate(c: ClearCandidate): void {
  if (c.type === 'wp_global_styles') {
    if (c.key !== 'styles' || c.slug !== null) {
      throw invalid(c, 'a styles candidate has the key "styles" and no slug')
    }
  } else if (c.type === 'wp_template' || c.type === 'wp_template_part' || c.type === 'wp_block') {
    const kind = c.type === 'wp_template' ? 'template' : c.type === 'wp_block' ? 'pattern' : 'part'
    if (typeof c.slug !== 'string') throw invalid(c, `a ${kind} candidate needs a slug`)
    themeFilePath(kind, c.slug) // throws on anything but a plain slug
    if (c.key !== `${kind}:${c.slug}`) {
      throw invalid(c, `the key does not match the ${kind} "${c.slug}"`)
    }
  } else {
    throw invalid(c, `"${String(c.type)}" is not a type bake clears`)
  }
  if (typeof c.modifiedGmt !== 'string' || !MODIFIED.test(c.modifiedGmt)) {
    throw invalid(c, `the modified time "${String(c.modifiedGmt)}" is not an ISO UTC time`)
  }
  if (typeof c.contentHash !== 'string' || !CONTENT_HASH.test(c.contentHash)) {
    throw invalid(c, 'the content hash is not a lowercase sha256')
  }
}

/** `value` as a PHP single-quoted string literal. */
function phpString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

const CLEAR_PHP = String.raw`
$stratawp_input = json_decode( __INPUT__, true );
$stratawp_reset = wp_json_encode( array( 'version' => 3, 'isGlobalStylesUserThemeJSON' => true ) );
$stratawp_out   = array(
	'cleared' => array(),
	'failed'  => array(),
);
if ( ! is_array( $stratawp_input ) || ! isset( $stratawp_input['theme'], $stratawp_input['candidates'] ) || ! is_string( $stratawp_input['theme'] ) || '' === $stratawp_input['theme'] || ! is_array( $stratawp_input['candidates'] ) ) {
	$stratawp_out['error'] = 'invalid input';
	$stratawp_input        = array(
		'theme'      => '',
		'candidates' => array(),
	);
}
$stratawp_theme     = $stratawp_input['theme'];
$stratawp_prefixes  = array(
	'wp_template'      => 'template:',
	'wp_template_part' => 'part:',
	'wp_block'         => 'pattern:',
);
$stratawp_trash_off = defined( 'EMPTY_TRASH_DAYS' ) && ! EMPTY_TRASH_DAYS;
$stratawp_any_reset = false;
$stratawp_any_block = false;

// The reader's conversion, so the modified times compare as the check read them.
$stratawp_iso = static function ( $gmt ) {
	if ( ! is_string( $gmt ) || '' === $gmt || str_starts_with( $gmt, '0000' ) ) {
		return '';
	}
	$time = strtotime( $gmt . ' UTC' );
	return false === $time ? '' : gmdate( 'Y-m-d\TH:i:s\Z', $time );
};

// The posts outside the trash that use synced pattern $id through a core/block ref.
$stratawp_uses = static function ( $id ) {
	$found = static function ( $blocks ) use ( &$found, $id ) {
		foreach ( $blocks as $block ) {
			$attrs = isset( $block['attrs'] ) && is_array( $block['attrs'] ) ? $block['attrs'] : array();
			if ( 'core/block' === ( $block['blockName'] ?? '' ) && isset( $attrs['ref'] ) && is_numeric( $attrs['ref'] ) && (int) $attrs['ref'] === $id ) {
				return true;
			}
			if ( ! empty( $block['innerBlocks'] ) && is_array( $block['innerBlocks'] ) && $found( $block['innerBlocks'] ) ) {
				return true;
			}
		}
		return false;
	};
	$ids = array();
	foreach ( array( 'wp:block', 'wp:core/block' ) as $needle ) {
		foreach ( get_posts(
			array(
				'post_type'        => array_values( array_diff( get_post_types(), array( 'revision' ) ) ),
				'post_status'      => array_values( array_diff( get_post_stati(), array( 'trash', 'auto-draft', 'inherit' ) ) ),
				's'                => $needle,
				'sentence'         => true,
				'search_columns'   => array( 'post_content' ),
				'numberposts'      => -1,
				'suppress_filters' => true,
			)
		) as $post ) {
			if ( (int) $post->ID !== $id && $found( parse_blocks( (string) $post->post_content ) ) ) {
				$ids[ (int) $post->ID ] = true;
			}
		}
	}
	ksort( $ids );
	return array_keys( $ids );
};

// Synced patterns last: the templates and parts that use them are trashed first.
$stratawp_ordered = array();
foreach ( array( false, true ) as $stratawp_blocks_now ) {
	foreach ( $stratawp_input['candidates'] as $stratawp_candidate ) {
		$stratawp_is_block = is_array( $stratawp_candidate ) && isset( $stratawp_candidate['type'] ) && 'wp_block' === $stratawp_candidate['type'];
		if ( $stratawp_is_block === $stratawp_blocks_now ) {
			$stratawp_ordered[] = $stratawp_candidate;
		}
	}
}

foreach ( $stratawp_ordered as $stratawp_candidate ) {
	$stratawp_key      = is_array( $stratawp_candidate ) && isset( $stratawp_candidate['key'] ) && is_string( $stratawp_candidate['key'] ) ? $stratawp_candidate['key'] : '';
	$stratawp_type     = is_array( $stratawp_candidate ) && isset( $stratawp_candidate['type'] ) && is_string( $stratawp_candidate['type'] ) ? $stratawp_candidate['type'] : '';
	$stratawp_slug     = is_array( $stratawp_candidate ) && isset( $stratawp_candidate['slug'] ) ? $stratawp_candidate['slug'] : null;
	$stratawp_modified = is_array( $stratawp_candidate ) && isset( $stratawp_candidate['modifiedGmt'] ) ? $stratawp_candidate['modifiedGmt'] : null;
	$stratawp_hash     = is_array( $stratawp_candidate ) && isset( $stratawp_candidate['contentHash'] ) ? $stratawp_candidate['contentHash'] : null;
	$stratawp_styles   = 'wp_global_styles' === $stratawp_type;
	$stratawp_block    = 'wp_block' === $stratawp_type;

	if ( $stratawp_styles ) {
		$stratawp_valid = 'styles' === $stratawp_key && null === $stratawp_slug;
	} else {
		$stratawp_valid = isset( $stratawp_prefixes[ $stratawp_type ] ) && is_string( $stratawp_slug ) && 1 === preg_match( '/^[A-Za-z0-9][A-Za-z0-9_-]*\z/', $stratawp_slug ) && $stratawp_prefixes[ $stratawp_type ] . $stratawp_slug === $stratawp_key;
	}
	if ( ! $stratawp_valid || ! is_string( $stratawp_modified ) || ! is_string( $stratawp_hash ) || 1 !== preg_match( '/^[0-9a-f]{64}\z/', $stratawp_hash ) ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'invalid candidate' );
		continue;
	}

	// No tax_query: WP_Query skips it once 'name' makes the query singular, so another theme's
	// post with this slug would come back too. Every post of the type (and slug) is read, and
	// only this theme's posts, by their wp_theme term names, count.
	$stratawp_args = array(
		'post_type'        => $stratawp_type,
		'post_status'      => 'publish',
		'numberposts'      => -1,
		'suppress_filters' => true,
	);
	if ( $stratawp_styles ) {
		// The reader's pick: this theme's newest record (ID breaks ties).
		$stratawp_args['orderby'] = array(
			'date' => 'DESC',
			'ID'   => 'DESC',
		);
	} else {
		$stratawp_args['name'] = $stratawp_slug;
	}
	$stratawp_mine = array();
	foreach ( get_posts( $stratawp_args ) as $stratawp_found ) {
		// A synced pattern belongs to the site, not a theme.
		if ( $stratawp_block ) {
			$stratawp_mine[] = $stratawp_found;
			continue;
		}
		$stratawp_found_names = wp_get_post_terms( $stratawp_found->ID, 'wp_theme', array( 'fields' => 'names' ) );
		if ( ! is_wp_error( $stratawp_found_names ) && is_array( $stratawp_found_names ) && in_array( $stratawp_theme, $stratawp_found_names, true ) ) {
			$stratawp_mine[] = $stratawp_found;
		}
	}
	if ( empty( $stratawp_mine ) ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'not found' );
		continue;
	}
	// More than one of this theme's posts with the slug is refused rather than guessed.
	if ( ! $stratawp_styles && count( $stratawp_mine ) > 1 ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'more than one post has this slug' );
		continue;
	}
	$stratawp_post = $stratawp_mine[0];
	$stratawp_id   = (int) $stratawp_post->ID;
	if ( $stratawp_id <= 0 ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'not found' );
		continue;
	}
	if ( $stratawp_type !== $stratawp_post->post_type ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'wrong type' );
		continue;
	}
	if ( ! $stratawp_styles && $stratawp_slug !== $stratawp_post->post_name ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'not found' );
		continue;
	}
	if ( 'publish' !== $stratawp_post->post_status ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'not published' );
		continue;
	}
	$stratawp_names = $stratawp_block ? null : wp_get_post_terms( $stratawp_id, 'wp_theme', array( 'fields' => 'names' ) );
	if ( ! $stratawp_block && ( is_wp_error( $stratawp_names ) || ! is_array( $stratawp_names ) || ! in_array( $stratawp_theme, $stratawp_names, true ) ) ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'other theme' );
		continue;
	}
	if ( $stratawp_iso( $stratawp_post->post_modified_gmt ) !== $stratawp_modified ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'edited on the site since the check' );
		continue;
	}
	// The modified time has one-second resolution; the content itself must match too.
	if ( hash( 'sha256', $stratawp_post->post_content ) !== $stratawp_hash ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'edited on the site since the check' );
		continue;
	}

	if ( $stratawp_styles ) {
		$stratawp_result = wp_update_post( wp_slash( array( 'ID' => $stratawp_id, 'post_content' => $stratawp_reset ) ), true );
		if ( is_wp_error( $stratawp_result ) || $stratawp_id !== (int) $stratawp_result ) {
			$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'could not be reset' );
			continue;
		}
		$stratawp_any_reset        = true;
		$stratawp_out['cleared'][] = array( 'key' => $stratawp_key, 'postId' => $stratawp_id, 'action' => 'reset' );
		continue;
	}

	if ( $stratawp_block ) {
		if ( 'unsynced' === get_post_meta( $stratawp_id, 'wp_pattern_sync_status', true ) ) {
			$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'no longer a synced pattern' );
			continue;
		}
		$stratawp_used = $stratawp_uses( $stratawp_id );
		if ( ! empty( $stratawp_used ) ) {
			$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'still used by post ' . implode( ', ', $stratawp_used ) );
			continue;
		}
	}

	// With the trash turned off, wp_trash_post deletes for good: refuse instead.
	if ( $stratawp_trash_off ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'the trash is turned off on this site (EMPTY_TRASH_DAYS is 0)' );
		continue;
	}
	if ( ! wp_trash_post( $stratawp_id ) ) {
		$stratawp_out['failed'][] = array( 'key' => $stratawp_key, 'reason' => 'could not be moved to the trash' );
		continue;
	}
	$stratawp_out['cleared'][] = array( 'key' => $stratawp_key, 'postId' => $stratawp_id, 'action' => 'trashed' );
	if ( $stratawp_block ) {
		$stratawp_any_block = true;
	}
}

if ( $stratawp_any_reset && function_exists( 'wp_clean_theme_json_cache' ) ) {
	wp_clean_theme_json_cache();
}
// WordPress caches the theme's pattern files: drop that cache so a pattern file baked since is
// registered now, and the wp:pattern blocks that replaced the trashed synced patterns render.
if ( $stratawp_any_block ) {
	$stratawp_theme_object = wp_get_theme( $stratawp_theme );
	if ( $stratawp_theme_object->exists() && method_exists( $stratawp_theme_object, 'delete_pattern_cache' ) ) {
		$stratawp_theme_object->delete_pattern_cache();
	}
}

echo __START__ . wp_json_encode( $stratawp_out ) . __END__;
`

/**
 * The clear script for `candidates` of `themeSlug`. Throws a BakeError before building anything
 * when the theme slug or a candidate fails its check. Titles are not sent: the PHP has no use
 * for them.
 */
export function buildClearCode(themeSlug: string, candidates: ClearCandidate[]): string {
  if (!THEME_SLUG.test(themeSlug)) {
    throw new BakeError(
      `Theme slug "${themeSlug}" has characters outside A-Z, a-z, 0-9, ".", "_" and "-".`
    )
  }
  const seen = new Set<string>()
  for (const c of candidates) {
    checkCandidate(c)
    if (seen.has(c.key)) throw invalid(c, 'it is listed twice')
    seen.add(c.key)
  }
  const payload = JSON.stringify({
    theme: themeSlug,
    candidates: candidates.map((c) => ({
      key: c.key,
      type: c.type,
      slug: c.slug,
      modifiedGmt: c.modifiedGmt,
      contentHash: c.contentHash,
    })),
  })
  const values: Record<string, string> = {
    __INPUT__: phpString(payload),
    __START__: phpMarker(CLEAR_START_MARKER),
    __END__: phpMarker(CLEAR_END_MARKER),
  }
  return CLEAR_PHP.replace(/__(?:INPUT|START|END)__/g, (token) => values[token])
}
