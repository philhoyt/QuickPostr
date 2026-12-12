/**
 * The front-end composer's configuration, printed by render.php as
 * `window.quickpostrConfig`. Read once at module load.
 */
export const config = window.quickpostrConfig ?? {};

/**
 * Largest file the WordPress media upload accepts, in bytes: the server's
 * limit when render.php supplies it, else 10 MB.
 */
export const MAX_UPLOAD_BYTES = config.maxUploadSize ?? 10 * 1024 * 1024;
