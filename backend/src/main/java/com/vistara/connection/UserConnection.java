package com.vistara.connection;

import com.vistara.user.AppUser;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "user_connections")
@Getter
@Setter
@NoArgsConstructor
public class UserConnection {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "requester_user_id", nullable = false)
    private AppUser requesterUser;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "recipient_user_id", nullable = false)
    private AppUser recipientUser;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ConnectionStatus status = ConnectionStatus.PENDING;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public boolean involves(UUID userId) {
        return userId != null && (requesterUser.getId().equals(userId) || recipientUser.getId().equals(userId));
    }

    public AppUser getPeerOf(UUID userId) {
        if (requesterUser.getId().equals(userId)) {
            return recipientUser;
        }
        return requesterUser;
    }

    public ViewerConnectionState viewerStateFor(UUID viewerId) {
        if (status == ConnectionStatus.CONNECTED) {
            return ViewerConnectionState.CONNECTED;
        }
        if (requesterUser.getId().equals(viewerId)) {
            return ViewerConnectionState.PENDING;
        }
        return ViewerConnectionState.INCOMING;
    }
}
