package com.icy.icy_backend.service.utils;

/** Le site source du minuteur est injoignable ou son contenu n'est plus lisible. */
public class ExecutiveHangarSourceException extends RuntimeException {
    public ExecutiveHangarSourceException(String message) {
        super(message);
    }

    public ExecutiveHangarSourceException(String message, Throwable cause) {
        super(message, cause);
    }
}
