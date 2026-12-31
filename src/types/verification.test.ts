import { describe, expect, it } from "vitest";

import {
    AffordabilityBand,
    VerificationDocumentType,
    VerificationSubjectType,
} from "./verification";
import { promptsFor } from "@/lib/verificationCatalogue";

/**
 * These enums are persisted integers, not labels.
 *
 * A stored 81 means "bank statement" forever. If this file and the server's
 * HousingHub.Model.Enums.Verification ever disagree, documents get relabelled in
 * the review UI and nothing anywhere fails — the reviewer simply approves the
 * wrong thing. The same reasoning covers the band: it is read off a response and
 * rendered as a sentence about somebody's money.
 */
describe("verification enum values match the server", () => {
    it("pins the financial subject type", () => {
        expect(VerificationSubjectType.Financial).toBe(4);
    });

    it("pins the financial document types", () => {
        expect(VerificationDocumentType.Payslip).toBe(80);
        expect(VerificationDocumentType.BankStatement).toBe(81);
        expect(VerificationDocumentType.LetterOfEmployment).toBe(82);
        expect(VerificationDocumentType.BusinessAccountStatement).toBe(83);
        expect(VerificationDocumentType.GuarantorLetter).toBe(84);
    });

    it("pins the affordability bands", () => {
        expect(AffordabilityBand.Unverified).toBe(0);
        expect(AffordabilityBand.Comfortable).toBe(1);
        expect(AffordabilityBand.Adequate).toBe(2);
        expect(AffordabilityBand.Stretched).toBe(3);
    });
});

describe("the document prompts a case asks for", () => {
    it("asks a renter for identity documents, not a CAC certificate", () => {
        // Identity used to fall through to the business set, which would have asked a
        // renter for a certificate of incorporation.
        const prompts = promptsFor(VerificationSubjectType.Identity);

        expect(prompts.map((p) => p.type)).toEqual([VerificationDocumentType.GovernmentIssuedId]);
    });

    it("offers five routes to proving affordability", () => {
        const prompts = promptsFor(VerificationSubjectType.Financial);

        expect(prompts.map((p) => p.type)).toEqual([
            VerificationDocumentType.BankStatement,
            VerificationDocumentType.Payslip,
            VerificationDocumentType.LetterOfEmployment,
            VerificationDocumentType.BusinessAccountStatement,
            VerificationDocumentType.GuarantorLetter,
        ]);
    });

    it("marks none of them required, because any one will do", () => {
        // Marking a payslip required would reject the trader with strong takings and
        // no employer, which is the exclusion this product exists to undo.
        const prompts = promptsFor(VerificationSubjectType.Financial);

        expect(prompts.every((p) => !p.required)).toBe(true);
    });
});
