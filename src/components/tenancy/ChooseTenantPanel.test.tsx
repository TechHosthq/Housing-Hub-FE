import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

import ChooseTenantPanel from "./ChooseTenantPanel";
import { AffordabilityBand } from "@/types/verification";

const candidates = vi.fn();

vi.mock("@/hooks/useTenancy", () => ({
    useTenancy: () => ({
        useCandidates: () => candidates(),
        useMyTenancies: () => ({ data: { data: [] }, isLoading: false }),
        selectCandidate: vi.fn(),
        isSelecting: false,
        withdrawTenancy: vi.fn(),
        isWithdrawing: false,
    }),
}));

vi.mock("@/store/useToastStore", () => ({
    useToastStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() }),
}));

const aCandidate = (over: Record<string, unknown> = {}) => ({
    data: {
        data: [
            {
                customerId: "c1",
                name: "Ada Obi",
                inspectionId: "i1",
                inspectedOn: "2026-11-02T10:00:00Z",
                isIdentityVerified: true,
                affordability: AffordabilityBand.Unverified,
                ...over,
            },
        ],
    },
    isLoading: false,
});

describe("ChooseTenantPanel: what an owner is told about a candidate", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        candidates.mockReturnValue(aCandidate());
    });

    /**
     * The band is the only thing we ever say about somebody's money, and an owner
     * will read it as fact. These assertions are about the sentence, not the markup.
     */
    it("says the rent sits comfortably when it does", () => {
        candidates.mockReturnValue(aCandidate({ affordability: AffordabilityBand.Comfortable }));

        render(<ChooseTenantPanel propertyId="p1" />);

        expect(screen.getByText(/sits comfortably within their verified income/i)).toBeTruthy();
    });

    it("says the rent fits when it is adequate", () => {
        candidates.mockReturnValue(aCandidate({ affordability: AffordabilityBand.Adequate }));

        render(<ChooseTenantPanel propertyId="p1" />);

        expect(screen.getByText(/rent fits their verified income/i)).toBeTruthy();
    });

    /**
     * Stretched informs, it does not reject. The owner still gets a Choose button,
     * because a guarantor, savings or family support are ordinary here and none of
     * them appear in a rent-to-income ratio.
     */
    it("names a stretch but still lets the owner choose them", () => {
        candidates.mockReturnValue(aCandidate({ affordability: AffordabilityBand.Stretched }));

        render(<ChooseTenantPanel propertyId="p1" />);

        expect(screen.getByText(/is a stretch on their verified income/i)).toBeTruthy();
        expect((screen.getByRole("button", { name: /choose/i }) as HTMLButtonElement).disabled).toBe(false);
    });

    /**
     * Somebody who was never asked is not somebody who failed. The wording has to
     * say "not checked" rather than imply a shortfall.
     */
    it("calls an unchecked candidate unchecked, not unaffordable", () => {
        render(<ChooseTenantPanel propertyId="p1" />);

        expect(screen.getByText(/affordability not checked/i)).toBeTruthy();
        expect(screen.queryByText(/stretch/i)).toBeFalsy();
    });

    /**
     * The income and the documents stay on our side. Leaking either would hand an
     * owner judgements they are not qualified to make and us a discrimination claim.
     */
    it("never shows a naira figure for the candidate's income", () => {
        candidates.mockReturnValue(aCandidate({ affordability: AffordabilityBand.Comfortable }));

        const { container } = render(<ChooseTenantPanel propertyId="p1" />);

        expect(container.textContent).not.toMatch(/₦/);
    });
});
