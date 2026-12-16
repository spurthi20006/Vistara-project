package com.vistara.feed;

import com.vistara.user.AppUser;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MapsId;
import jakarta.persistence.OneToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/**
 * Pin relationship keeping {@link Post#getAuthorUser()} immutable.
 */
@Entity
@Table(name = "post_pins")
@Getter
@Setter
@NoArgsConstructor
public class PostPin {

    @Id
    @Column(name = "post_id")
    private UUID postId;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @MapsId
    @JoinColumn(name = "post_id")
    private Post post;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "pinned_by_user_id", nullable = false)
    private AppUser pinnedByUser;

    @Column(name = "pinned_at", nullable = false)
    private Instant pinnedAt;

    @PrePersist
    void onCreate() {
        if (this.pinnedAt == null) {
            this.pinnedAt = Instant.now();
        }
    }
}
