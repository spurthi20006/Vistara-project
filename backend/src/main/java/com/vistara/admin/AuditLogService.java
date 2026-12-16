package com.vistara.admin;

import com.vistara.admin.dto.AuditLogDto;
import com.vistara.user.AppUser;
import com.vistara.user.AppUserRepository;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuditLogService {

    private final AuditLogRepository auditLogRepository;
    private final AppUserRepository appUserRepository;

    @Transactional
    public void record(
            UUID adminUserId,
            String actionType,
            String targetEntityType,
            UUID targetId,
            String targetEmail,
            String targetRole,
            String reason,
            Map<String, Object> details
    ) {
        AppUser actor = appUserRepository.getReferenceById(adminUserId);
        AuditLog entry = new AuditLog();
        entry.setAdminUser(actor);
        entry.setActionType(actionType);
        entry.setTargetEntityType(targetEntityType);
        entry.setTargetId(targetId);
        entry.setTargetEmail(targetEmail);
        entry.setTargetRole(targetRole);
        entry.setReason(StringUtils.hasText(reason) ? reason.trim() : null);
        entry.setDetailsJson(details != null ? new LinkedHashMap<>(details) : new LinkedHashMap<>());
        auditLogRepository.save(entry);
    }

    @Transactional(readOnly = true)
    public Page<AuditLogDto> listAuditLogs(String actionType, String search, int page, int size) {
        Pageable pageable = PageRequest.of(
                Math.max(page, 0),
                size <= 0 ? 20 : Math.min(size, 100),
                Sort.by(Sort.Direction.DESC, "createdAt")
        );

        Specification<AuditLog> spec = (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("adminUser", JoinType.INNER);
            }
            List<Predicate> predicates = new ArrayList<>();
            if (StringUtils.hasText(actionType)) {
                predicates.add(cb.equal(root.get("actionType"), actionType.trim()));
            }
            if (StringUtils.hasText(search)) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(cb.coalesce(root.get("targetEmail"), "")), pattern),
                        cb.like(cb.lower(root.get("actionType")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("reason"), "")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        return auditLogRepository.findAll(spec, pageable).map(AuditLogDto::from);
    }
}
