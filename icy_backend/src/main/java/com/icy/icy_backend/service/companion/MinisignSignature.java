package com.icy.icy_backend.service.companion;

import org.bouncycastle.crypto.digests.Blake2bDigest;
import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters;
import org.bouncycastle.crypto.signers.Ed25519Signer;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.Optional;

/**
 * Signature d'un installateur d'Icy Companion, au format minisign produit par « tauri build ».
 *
 * <p>Le commentaire de confiance (qui porte la version) est signé à part du fichier : {@link #parse} le vérifie
 * avant que le moindre octet de l'installateur soit lu, {@link #matches} vérifie ensuite le fichier.</p>
 */
public final class MinisignSignature {

    /** Fichier signé par son empreinte BLAKE2b, seul mode utilisé par Tauri. */
    private static final byte[] PREHASHED = {'E', 'D'};
    private static final byte[] KEY_ALGORITHM = {'E', 'd'};
    private static final int HEADER = 10;
    private static final int SIGNATURE = 64;
    private static final String TRUSTED_COMMENT = "trusted comment: ";
    private static final int DIGEST_BITS = 512;

    private final Ed25519PublicKeyParameters key;
    private final byte[] signature;
    private final String trustedComment;

    private MinisignSignature(Ed25519PublicKeyParameters key, byte[] signature, String trustedComment) {
        this.key = key;
        this.signature = signature;
        this.trustedComment = trustedComment;
    }

    /**
     * @param encodedKey       clé publique, telle que l'écrit « tauri signer generate » (.pub)
     * @param encodedSignature contenu du fichier .sig de l'installateur
     * @return vide si la signature est illisible, vient d'une autre clé ou si son commentaire a été modifié
     */
    public static Optional<MinisignSignature> parse(String encodedKey, String encodedSignature) {
        try {
            byte[] rawKey = Base64.getDecoder().decode(lines(encodedKey)[1]);
            String[] lines = lines(encodedSignature);
            byte[] raw = Base64.getDecoder().decode(lines[1]);
            byte[] global = Base64.getDecoder().decode(lines[3]);
            if (rawKey.length != HEADER + Ed25519PublicKeyParameters.KEY_SIZE
                    || !Arrays.equals(rawKey, 0, 2, KEY_ALGORITHM, 0, 2)
                    || raw.length != HEADER + SIGNATURE
                    || !Arrays.equals(raw, 0, 2, PREHASHED, 0, 2)
                    || !Arrays.equals(raw, 2, HEADER, rawKey, 2, HEADER)
                    || global.length != SIGNATURE
                    || !lines[2].startsWith(TRUSTED_COMMENT)) {
                return Optional.empty();
            }
            var key = new Ed25519PublicKeyParameters(rawKey, HEADER);
            byte[] signature = Arrays.copyOfRange(raw, HEADER, raw.length);
            String comment = lines[2].substring(TRUSTED_COMMENT.length());
            return verify(key, global, signature, comment.getBytes(StandardCharsets.UTF_8))
                    ? Optional.of(new MinisignSignature(key, signature, comment))
                    : Optional.empty();
        } catch (IllegalArgumentException | ArrayIndexOutOfBoundsException e) {
            return Optional.empty();
        }
    }

    /** Version pour laquelle l'installateur a été signé. */
    public Optional<String> version() {
        return Arrays.stream(trustedComment.split("\t"))
                .filter(field -> field.startsWith("version:"))
                .map(field -> field.substring("version:".length()))
                .findFirst();
    }

    /** Empreinte à remplir avec les octets du fichier, puis à donner à {@link #matches}. */
    public static Blake2bDigest digest() {
        return new Blake2bDigest(DIGEST_BITS);
    }

    public boolean matches(Blake2bDigest file) {
        byte[] hash = new byte[file.getDigestSize()];
        file.doFinal(hash, 0);
        return verify(key, signature, hash);
    }

    private static boolean verify(Ed25519PublicKeyParameters key, byte[] signature, byte[]... parts) {
        Ed25519Signer verifier = new Ed25519Signer();
        verifier.init(false, key);
        for (byte[] part : parts) {
            verifier.update(part, 0, part.length);
        }
        return verifier.verifySignature(signature);
    }

    private static String[] lines(String encoded) {
        return new String(Base64.getDecoder().decode(encoded.trim()), StandardCharsets.UTF_8).split("\r?\n");
    }
}
