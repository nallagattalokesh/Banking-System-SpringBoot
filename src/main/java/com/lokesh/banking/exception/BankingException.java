package com.lokesh.banking.exception;

public class BankingException extends RuntimeException {
    public BankingException(String message) {
        super(message);
    }
}