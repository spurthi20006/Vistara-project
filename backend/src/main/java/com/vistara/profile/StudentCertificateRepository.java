package com.vistara.profile;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface StudentCertificateRepository extends JpaRepository<StudentCertificate, UUID> {

    List<StudentCertificate> findAllByStudentProfileUserIdOrderByCreatedAtDesc(UUID studentUserId);

    Optional<StudentCertificate> findByIdAndStudentProfileUserId(UUID id, UUID studentUserId);
}
