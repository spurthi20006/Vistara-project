package com.vistara.messaging;

import com.vistara.messaging.dto.MessagingDtos;
import com.vistara.security.VistaraUserPrincipal;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/conversations")
@PreAuthorize("hasAnyRole('STUDENT', 'ALUMNI')")
@RequiredArgsConstructor
public class ConversationController {

    private final ConversationService conversationService;

    @GetMapping
    public ResponseEntity<List<MessagingDtos.ConversationResponse>> list(
            @AuthenticationPrincipal VistaraUserPrincipal principal
    ) {
        return ResponseEntity.ok(conversationService.listConversations(principal.appUserId()));
    }

    @PostMapping
    public ResponseEntity<MessagingDtos.ConversationResponse> createOrGet(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @Valid @RequestBody MessagingDtos.CreateConversationRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
                conversationService.createOrGetConversation(principal.appUserId(), request.targetUserId())
        );
    }

    @GetMapping("/{conversationId}/messages")
    public ResponseEntity<Page<MessagingDtos.MessageResponse>> history(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID conversationId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(
                conversationService.getHistory(principal.appUserId(), conversationId, page, size)
        );
    }

    @PostMapping("/{conversationId}/messages")
    public ResponseEntity<MessagingDtos.MessageResponse> send(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID conversationId,
            @Valid @RequestBody MessagingDtos.SendMessageRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
                conversationService.sendMessage(principal.appUserId(), conversationId, request.getText())
        );
    }

    @PatchMapping("/{conversationId}/read")
    public ResponseEntity<Map<String, Instant>> markRead(
            @AuthenticationPrincipal VistaraUserPrincipal principal,
            @PathVariable UUID conversationId
    ) {
        return ResponseEntity.ok(Map.of(
                "readAt", conversationService.markRead(principal.appUserId(), conversationId)
        ));
    }
}
