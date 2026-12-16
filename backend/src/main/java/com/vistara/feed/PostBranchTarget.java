package com.vistara.feed;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MapsId;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.util.UUID;

@Entity
@Table(name = "post_branch_targets")
@Getter
@Setter
@NoArgsConstructor
public class PostBranchTarget {

    @EmbeddedId
    private PostBranchTargetId id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @MapsId("postId")
    @JoinColumn(name = "post_id")
    private Post post;

    public PostBranchTarget(Post post, String branchCode) {
        this.id = new PostBranchTargetId(post.getId(), branchCode);
        this.post = post;
    }

    @Embeddable
    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class PostBranchTargetId implements Serializable {
        @Column(name = "post_id")
        private UUID postId;

        @Column(name = "branch_code", length = 20)
        private String branchCode;
    }
}
