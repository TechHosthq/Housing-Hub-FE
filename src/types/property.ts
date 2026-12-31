import { VerificationTier } from '@/types/verification';
import { ApiResponse, PaginatedResponse } from "./auth";

// Must match backend HousingHub.Model.Enums.PropertyType exactly.
//
// These cross the wire as integers, so a disagreement does not fail — it saves
// the wrong thing. This list previously read House=1, Apartment=2, Guesthouse=3,
// Flat=4, Duplex=5 against the server's Apartment=1, House=2, Land=3, Duplex=4,
// Bungalow=5: every listing was stored as a different type than the one chosen,
// and two of the options named nothing the server had.
export enum PropertyType {
    Apartment = 1,
    House = 2,
    Land = 3,
    Duplex = 4,
    Bungalow = 5
}

// Must match backend HousingHub.Model.Enums.PropertyAvailability exactly.
// Named Rented rather than Occupied to match the server, and UnderOffer was
// absent here so the state was unreachable from this app.
export enum AvailabilityStatus {
    Available = 1,
    Rented = 2,
    Sold = 3,
    UnderOffer = 4
}

// Must match backend HousingHub.Model.Enums.PropertyLeaseType exactly.
// Sale was 2 here and Lease is 2 on the server, so every listing put up for
// sale was recorded as a lease.
export enum PropertyLeaseType {
    Rent = 1,
    Lease = 2,
    Sale = 3
}

// Must match backend HousingHub.Model.Enums.PropertyFileType exactly.
export enum PropertyFileType {
    Image = 1,
    Video = 2
}

export interface PropertyFile {
    id: string;
    dateCreated: string;
    dateModified: string;
    fileUrl: string | null;
    type: number;
    dateUploaded: string;
    propertyId: string;
}

export interface PropertyAddress {
    id: string;
    dateCreated: string;
    dateModified: string;
    place: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    postalCode: string | null;
    propertyId: string;
}

export interface PropertyDetail {
    id: string;
    dateCreated: string;
    dateModified: string;
    title: string | null;
    description: string | null;
    propertyType: PropertyType;
    price: number;
    availability: AvailabilityStatus;
    propertyLeaseType: PropertyLeaseType;
    features: number;
    /**
     * Bedroom count, or null when the lister did not state one.
     *
     * Null is not zero. Land has no bedrooms; a listing created before the field
     * existed simply never said, and every one of those reads as null. Render
     * nothing for null — a "0 Bedrooms" line is a claim nobody made.
     */
    bedrooms: number | null;
    /** Bathroom count, or null when the lister did not state one. Same rule as bedrooms. */
    bathrooms: number | null;
    /**
     * The most of a candidate's income this owner will let the rent take.
     *
     * Null means the platform default. Only ever used to grade candidates for this
     * owner's own eyes — it filters nothing and rejects nobody.
     */
    maxRentToIncomePercent: number | null;
    contactPersonName: string | null;
    contactPersonEmail: string | null;
    contactPersonPhoneNumber: string | null;
    ownerId: string;
    addressId: string;
    latitude: number | null;
    longitude: number | null;
    viewCount: number;
    isPublished: boolean;
    publishedAt: string | null;
    isVerified: boolean;
    verifiedAt: string | null;
    /**
     * The person who listed this has passed Housing Hub's identity check.
     *
     * Means: a government ID was submitted and an admin matched it to the account
     * holder. Does NOT mean they own the property or have the right to let it —
     * that is title verification, which does not exist yet. Copy rendered from this
     * flag must not imply otherwise.
     */
    isOwnerVerified: boolean;
    /**
     * Highest verification the lister currently holds. Drives the single badge —
     * see VerifiedOwnerBadge for why it is one badge rather than one per check.
     */
    ownerVerificationTier: VerificationTier;
    /**
     * Strongest claim for THIS listing — the owner's tier, raised to TitleVerified
     * when the property's own title has been checked and the badge is enabled
     * server-side. This is what the badge should render.
     */
    listingVerificationTier: VerificationTier;
    /** Owner's display name. Populated on single-property reads. */
    ownerName?: string | null;
    files: PropertyFile[];
    /** Count of open (Pending or Rescheduled) inspection requests. Only populated on owner-list endpoints. */
    inspectionCount?: number;
    propertyAddress?: PropertyAddress;
}

export interface PropertyDashboardStats {
    totalProperties: number;
    activeListings: number;
    pendingInspections: number;
    completedInspections: number;
}

export interface CreatePropertyRequest {
    title: string;
    description: string;
    propertyType: PropertyType;
    price: number;
    availability: AvailabilityStatus;
    propertyLeaseType: PropertyLeaseType;
    features: number;
    contactPersonName: string;
    contactPersonEmail: string;
    contactPersonPhoneNumber: string;
    ownerId: string;
    place: string;
    city: string;
    state: string;
    country: string;
    postalCode: string;
    /** Omit rather than sending 0 when the owner did not state a count. */
    bedrooms?: number | null;
    bathrooms?: number | null;
    /** The owner's affordability threshold, or null for the platform default. */
    maxRentToIncomePercent?: number | null;
    files: File[];
    /** true = publish immediately, false = save as draft. Defaults to publish. */
    publish?: boolean;
    /** Set true to proceed anyway after the backend warned this looks like a duplicate listing. */
    confirmDuplicate?: boolean;
}

export interface PossibleDuplicate {
    propertyId: string;
    title: string;
    address: string;
}

export interface CreatePropertyResult {
    property: PropertyDetail | null;
    possibleDuplicate: PossibleDuplicate | null;
}

export interface UpdatePropertyRequest {
    id: string;
    title: string | null;
    description: string | null;
    propertyType: PropertyType;
    price: number | null;
    availability: AvailabilityStatus;
    propertyLeaseType: PropertyLeaseType;
    features: number;
    contactPersonName: string | null;
    contactPersonEmail: string | null;
    contactPersonPhoneNumber: string | null;
    /** Null means "not supplied by this edit" — the stored count is left alone. */
    bedrooms?: number | null;
    bathrooms?: number | null;
    /**
     * The owner's affordability threshold. Null means "not supplied by this edit".
     */
    maxRentToIncomePercent?: number | null;
    propertyAddress: {
        place: string | null;
        city: string | null;
        state: string | null;
        country: string | null;
        postalCode: string | null;
    };
    authenticatedUserId: string;
}

export interface PropertyQueryParams {
    pageNumber?: number;
    pageSize?: number;
    search?: string;
    features?: number;
    propertyType?: string;
    minPrice?: number;
    maxPrice?: number;
    city?: string;
    state?: string;
    bedrooms?: number;
    bathrooms?: number;
}

export type PropertyResponse = ApiResponse<PropertyDetail>;
export type CreatePropertyResponse = ApiResponse<CreatePropertyResult>;
export type PropertiesResponse = ApiResponse<PaginatedResponse<PropertyDetail>>;
export type PropertyDashboardResponse = ApiResponse<PropertyDashboardStats>;
export type PropertyFilesResponse = ApiResponse<PropertyFile[]>;
export type PropertyAddressResponse = ApiResponse<PropertyAddress>;
