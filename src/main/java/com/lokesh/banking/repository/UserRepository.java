package com.lokesh.banking.repository;

import com.lokesh.banking.model.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByEmailIgnoreCase(String email);
    Optional<User> findByActiveSessionToken(String activeSessionToken);
}