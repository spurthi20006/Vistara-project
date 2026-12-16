package com.vistara.meta;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Public reference metadata endpoints.
 */
@RestController
@RequestMapping("/api/v1/meta")
@RequiredArgsConstructor
@Tag(name = "Metadata", description = "Public reference data such as academic branches")
public class BranchController {

    private final BranchRepository branchRepository;

    @GetMapping("/branches")
    @Operation(summary = "List academic branches", description = "Returns all 13 BIET academic branches ordered for display.")
    public ResponseEntity<List<BranchDto>> listBranches() {
        List<BranchDto> branches = branchRepository.findAllByOrderByDisplayOrderAsc().stream()
                .map(BranchDto::from)
                .toList();
        return ResponseEntity.ok(branches);
    }
}
