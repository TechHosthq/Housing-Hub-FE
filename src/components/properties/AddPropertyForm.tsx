"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronLeft, ChevronRight, ChevronDown, Upload, X, Loader2, Play } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import PropertyPublishedModal from "./PropertyPublishedModal";
import { useProperty } from "@/hooks/useProperty";
import { PropertyType, AvailabilityStatus, PropertyLeaseType, PropertyFile, PropertyFileType } from "@/types/property";
import { useAuth } from "@/hooks/useAuth";
import { useCustomer } from "@/hooks/useCustomer";
import { useRouter } from "next/navigation";
import { NIGERIAN_STATES } from "@/lib/nigerianStates";
import { useToastStore } from "@/store/useToastStore";
import { resolveApiError } from "@/utils/errorResolver";

// Derived from the enum rather than a parallel array of names. The array version
// was indexed two different ways in this file — `idx as PropertyType` on click
// (0-based, so the first chip sent 0, which no enum member has and the API
// rejected outright) and `PROPERTY_TYPES[propertyType]` for the label (treating
// a 1-based value as a 0-based index, so the review step named the wrong type).
// Keying off the enum makes both impossible.
const PROPERTY_TYPE_OPTIONS: { value: PropertyType; label: string }[] = [
    { value: PropertyType.Apartment, label: "Apartment" },
    { value: PropertyType.House, label: "House" },
    { value: PropertyType.Land, label: "Land" },
    { value: PropertyType.Duplex, label: "Duplex" },
    { value: PropertyType.Bungalow, label: "Bungalow" },
];

const propertyTypeLabel = (value: PropertyType) =>
    PROPERTY_TYPE_OPTIONS.find(o => o.value === value)?.label ?? "";

const FEATURES = ["Wifi", "Car Pack", "Security Camera", "Swimming Pool", "Gym", "Generator", "Balcony"];

const FEATURES_MAP: Record<string, number> = {
    "Wifi": 1,
    "Car Pack": 2,
    "Security Camera": 4,
    "Swimming Pool": 8,
    "Gym": 16,
    "Generator": 32,
    "Balcony": 64
};

// File extensions match the backend's ValidateFile allowlist exactly (PropertyCommandService).
// Size is capped well below the backend's own 10MB limit because uploads go through API
// Gateway + Lambda, which has a hard 6MB payload ceiling (worse once multipart/base64
// overhead is added) — stopgap until uploads move to direct-to-S3 presigned URLs.
const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024;
const ALLOWED_FILE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".mp4", ".mov", ".avi", ".mkv", ".webm"];

interface AddPropertyFormProps {
    editPropertyId?: string;
}

export default function AddPropertyForm({ editPropertyId }: AddPropertyFormProps = {}) {
    const isEditMode = !!editPropertyId;

    // Navigation State
    const [step, setStep] = useState(1);
    const router = useRouter();
    const { user } = useAuth();
    const { showSuccess, showError } = useToastStore();
    const {
        createProperty, isCreating,
        updateProperty, isUpdating,
        useGetProperty, usePropertyAddress,
        uploadFiles,
        deleteFile, isDeletingFile,
        setPublished, isSettingPublished,
    } = useProperty();
    const { useGetCustomer } = useCustomer();

    // Edit mode: load the existing property + address to prefill the form.
    const { data: existingPropertyResponse } = useGetProperty(editPropertyId || null);
    const { data: existingAddressResponse } = usePropertyAddress(editPropertyId || null);
    const [hasPrefilled, setHasPrefilled] = useState(false);
    const [existingFiles, setExistingFiles] = useState<PropertyFile[]>([]);
    
    // KYC Verification Check
    const { data: customerResponse, isLoading: isLoadingCustomer } = useGetCustomer(user?.id || null);
    const isKycVerified = customerResponse?.data?.isKycVerified;

    const [showKycModal, setShowKycModal] = useState(false);

    // The modal is raised when someone tries to *publish* unverified, not on arrival.
    //
    // It used to open the moment the page loaded, which walled off the whole form.
    // Verification now gates publishing only — the server enforces the same rule, so
    // this is no longer the control, just the explanation. An owner can build their
    // listing while their documents are in review and publish it the day they're
    // approved, instead of bouncing off a modal and possibly not coming back.
    useEffect(() => {
        if (isKycVerified) setShowKycModal(false);
    }, [isKycVerified]);

    const awaitingVerification = !isLoadingCustomer && customerResponse?.data && !isKycVerified;

    // Step 1 State
    const [propertyType, setPropertyType] = useState<PropertyType>(PropertyType.House);
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [availability, setAvailability] = useState<AvailabilityStatus>(AvailabilityStatus.Available);
    const [address, setAddress] = useState("");
    const [city, setCity] = useState("");
    const [state, setState] = useState("Lagos");
    const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);

    // Held as strings, not numbers, because "" has to mean "not stated" and stay
    // distinguishable from 0 all the way to the API — a renter reads "0 Bedrooms"
    // as a claim, and it would be one nobody made.
    const [bedrooms, setBedrooms] = useState("");
    const [bathrooms, setBathrooms] = useState("");

    // Blank means "use the platform default", which is what every listing made
    // before this field existed does. Stored as a string so an owner can clear it.
    const [maxRentToIncome, setMaxRentToIncome] = useState("");

    // Success Modal State
    const [isPublishedModalOpen, setIsPublishedModalOpen] = useState(false);
    const [duplicateWarning, setDuplicateWarning] = useState<{ title: string; address: string } | null>(null);
    const [pendingPublish, setPendingPublish] = useState(true);
    const [images, setImages] = useState<File[]>([]);
    const [previews, setPreviews] = useState<string[]>([]);
    const [imageError, setImageError] = useState("");
    const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
    const existingFileItems = isEditMode
        ? existingFiles.filter((f): f is PropertyFile & { fileUrl: string } => !!f.fileUrl)
        : [];
    const existingFileUrls = existingFileItems.map((f) => f.fileUrl);
    const allPreviewItems = [
        ...existingFileItems.map((f) => ({ url: f.fileUrl, isVideo: f.type === PropertyFileType.Video })),
        ...previews.map((url, i) => ({ url, isVideo: images[i]?.type.startsWith("video/") ?? false })),
    ];

    const handleDeleteExistingFile = (fileId: string) => {
        if (!editPropertyId) return;
        deleteFile({ propertyId: editPropertyId, fileId }, {
            onSuccess: () => setExistingFiles((prev) => prev.filter((f) => f.id !== fileId)),
        });
    };

    // Step 2 State
    const [listingType, setListingType] = useState<PropertyLeaseType>(PropertyLeaseType.Rent);
    const [price, setPrice] = useState("350000");
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");

    const fileInputRef = useRef<HTMLInputElement>(null);

    // Sync names from auth if available (skipped once we've prefilled from an existing property)
    useEffect(() => {
        if (user && !isEditMode) {
            setFirstName(user.firstName || "");
            setLastName(user.lastName || "");
            setEmail(user.email || "");
            setPhone(user.phoneNumber || "");
        }
    }, [user, isEditMode]);

    // Prefill the form from the existing property once it loads.
    useEffect(() => {
        if (!isEditMode || hasPrefilled || !existingPropertyResponse?.data) return;

        const p = existingPropertyResponse.data;
        setPropertyType(p.propertyType);
        setTitle(p.title || "");
        setDescription(p.description || "");
        setAvailability(p.availability);
        setListingType(p.propertyLeaseType);
        setPrice(String(p.price));
        setBedrooms(p.bedrooms != null ? String(p.bedrooms) : "");
        setBathrooms(p.bathrooms != null ? String(p.bathrooms) : "");
        setMaxRentToIncome(
            p.maxRentToIncomePercent != null ? String(p.maxRentToIncomePercent) : "",
        );
        const [first, ...rest] = (p.contactPersonName || "").split(" ");
        setFirstName(first || "");
        setLastName(rest.join(" "));
        setEmail(p.contactPersonEmail || "");
        setPhone(p.contactPersonPhoneNumber || "");
        setSelectedFeatures(
            Object.entries(FEATURES_MAP)
                .filter(([, bit]) => (p.features & bit) !== 0)
                .map(([name]) => name)
        );
        setExistingFiles(p.files || []);
        setHasPrefilled(true);
    }, [isEditMode, hasPrefilled, existingPropertyResponse]);

    useEffect(() => {
        if (!isEditMode || !existingAddressResponse?.data) return;

        const addr = existingAddressResponse.data;
        setAddress(addr.place || "");
        setCity(addr.city || "");
        setState(addr.state || "Lagos");
    }, [isEditMode, existingAddressResponse]);

    // Validation
    const isStep1Valid =
        title.trim() !== "" &&
        description.trim() !== "" &&
        address.trim() !== "" &&
        city !== "" &&
        state !== "" &&
        (isEditMode ? existingFiles.length + images.length > 0 : images.length > 0);

    const isStep2Valid =
        price.trim() !== "" &&
        firstName.trim() !== "" &&
        lastName.trim() !== "" &&
        phone.trim() !== "";

    // Land has no rooms to count, so the inputs are hidden for it — and the values
    // are dropped on submit rather than merely hidden, so switching the type to Land
    // after typing a number cannot leave a stale count on the listing.
    const hasRoomCounts = propertyType !== PropertyType.Land;

    const roomCountForSubmit = (value: string): number | null => {
        if (!hasRoomCounts) return null;
        const trimmed = value.trim();
        if (trimmed === "") return null;
        const parsed = Number(trimmed);
        return Number.isInteger(parsed) && parsed >= 0 && parsed <= 50 ? parsed : null;
    };

    /**
     * The owner's affordability threshold, or null to use the platform default.
     *
     * Anything outside the range the server accepts is sent as null rather than
     * clamped here: the server clamps, and silently sending a different number than
     * the owner typed would be worse than falling back to the default.
     */
    const thresholdForSubmit = (): number | null => {
        const trimmed = maxRentToIncome.trim();
        if (trimmed === "") return null;
        const parsed = Number(trimmed);
        return Number.isInteger(parsed) && parsed >= 10 && parsed <= 60 ? parsed : null;
    };

    const roomCountInput = (
        label: string,
        value: string,
        setValue: (next: string) => void,
        placeholder: string
    ) => (
        <div>
            <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                {label}
            </label>
            <input
                // type="text" with a numeric keypad, not type="number": a controlled
                // number input reports intermediate states like "3." and "3e" as an
                // empty string, so a rejected keystroke would silently clear the box.
                type="text"
                inputMode="numeric"
                value={value}
                // Digits only, and bounded to what the API accepts, so a typo cannot be
                // saved and then shown to renters as fact.
                onChange={(e) => {
                    const next = e.target.value;
                    if (next === "") { setValue(""); return; }
                    if (!/^\d{1,2}$/.test(next)) return;
                    if (Number(next) > 50) return;
                    setValue(next);
                }}
                placeholder={placeholder}
                className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100 placeholder:text-gray-300 dark:placeholder:text-gray-600"
            />
        </div>
    );

    const toggleFeature = (feature: string) => {
        setSelectedFeatures(prev =>
            prev.includes(feature) ? prev.filter(f => f !== feature) : [...prev, feature]
        );
    };

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (files.length + images.length > 10) {
            setImageError("Maximum 10 files allowed.");
            e.target.value = "";
            return;
        }

        const validFiles: File[] = [];
        let error = "";
        for (const file of files) {
            const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
            if (!ALLOWED_FILE_EXTENSIONS.includes(ext)) {
                error = `${file.name}: unsupported file type. Use JPG, PNG, GIF, WEBP, or BMP images (or MP4, MOV, AVI, MKV, WEBM videos).`;
                continue;
            }
            if (file.size > MAX_FILE_SIZE_BYTES) {
                error = `${file.name}: file is larger than 4MB.`;
                continue;
            }
            validFiles.push(file);
        }
        setImageError(error);

        if (validFiles.length === 0) {
            e.target.value = "";
            return;
        }

        const newImages = [...images, ...validFiles];
        setImages(newImages);

        const newPreviews = validFiles.map(file => URL.createObjectURL(file));
        setPreviews(prev => [...prev, ...newPreviews]);
        e.target.value = "";
    };

    const removeImage = (index: number) => {
        setImages(prev => prev.filter((_, i) => i !== index));
        setPreviews(prev => {
            const filtered = prev.filter((_, i) => i !== index);
            URL.revokeObjectURL(prev[index]);
            return filtered;
        });
    };

    // publish=false saves the listing as a draft the owner can publish later (item 21).
    const handlePublish = async (publish: boolean = true, confirmDuplicate: boolean = false) => {
        if (!user) {
            showError("You must be logged in to publish a property.");
            return;
        }

        const featuresValue = selectedFeatures.reduce((acc, feature) => acc | FEATURES_MAP[feature], 0);

        createProperty({
            title,
            description,
            propertyType,
            price: parseFloat(price.replace(/,/g, '')),
            availability,
            propertyLeaseType: listingType,
            features: featuresValue,
            contactPersonName: `${firstName} ${lastName}`,
            contactPersonEmail: email,
            contactPersonPhoneNumber: phone,
            ownerId: user.id,
            place: address,
            city,
            state,
            country: "Nigeria",
            postalCode: "100001",
            bedrooms: roomCountForSubmit(bedrooms),
            bathrooms: roomCountForSubmit(bathrooms),
            maxRentToIncomePercent: thresholdForSubmit(),
            files: images,
            publish,
            confirmDuplicate
        }, {
            onSuccess: (response) => {
                if (response.data?.possibleDuplicate) {
                    setPendingPublish(publish);
                    setDuplicateWarning({
                        title: response.data.possibleDuplicate.title,
                        address: response.data.possibleDuplicate.address
                    });
                    return;
                }
                if (publish) {
                    setIsPublishedModalOpen(true);
                } else {
                    router.push("/properties");
                }
            },
            onError: (error: unknown) => {
                // resolveApiError rather than reaching into the body: it handles the
                // envelope, ProblemDetails and a missing body alike, and never
                // surfaces axios's own text.
                showError(resolveApiError(error));
            }
        });
    };

    const handleConfirmDuplicate = () => {
        setDuplicateWarning(null);
        handlePublish(pendingPublish, true);
    };

    const handleUpdate = (publishAfterSave: boolean = false) => {
        if (!editPropertyId) return;

        if (!user) {
            showError("Your session has expired. Please log in again.");
            router.push("/login");
            return;
        }

        const featuresValue = selectedFeatures.reduce((acc, feature) => acc | FEATURES_MAP[feature], 0);

        const finishUp = () => {
            showSuccess(publishAfterSave ? "Property updated and published." : "Property updated successfully.");
            if (publishAfterSave) {
                setPublished({ id: editPropertyId, publish: true }, {
                    onSettled: () => router.push("/properties"),
                });
            } else {
                router.push("/properties");
            }
        };

        updateProperty({
            id: editPropertyId,
            data: {
                id: editPropertyId,
                title,
                description,
                propertyType,
                price: parseFloat(price.replace(/,/g, '')),
                availability,
                propertyLeaseType: listingType,
                features: featuresValue,
                contactPersonName: `${firstName} ${lastName}`,
                contactPersonEmail: email,
                contactPersonPhoneNumber: phone,
                // null leaves the stored count alone rather than clearing it — the API
                // treats every field on an update as a patch. The field is labelled
                // accordingly in edit mode so a cleared box is not a silent no-op.
                bedrooms: roomCountForSubmit(bedrooms),
                bathrooms: roomCountForSubmit(bathrooms),
            maxRentToIncomePercent: thresholdForSubmit(),
                propertyAddress: {
                    place: address,
                    city,
                    state,
                    country: "Nigeria",
                    postalCode: existingAddressResponse?.data?.postalCode || "100001",
                },
                authenticatedUserId: user.id,
            }
        }, {
            onSuccess: () => {
                if (images.length > 0) {
                    uploadFiles({ id: editPropertyId, files: images }, {
                        onSettled: finishUp,
                    });
                } else {
                    finishUp();
                }
            },
            onError: (error: unknown) => {
                // resolveApiError rather than reaching into the body: it handles the
                // envelope, ProblemDetails and a missing body alike, and never
                // surfaces axios's own text.
                showError(resolveApiError(error));
            }
        });
    };

    const renderStep1 = () => (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-20 gap-y-12">
            <div className="space-y-10">
                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Property Type
                    </label>
                    <div className="flex flex-wrap gap-3">
                        {PROPERTY_TYPE_OPTIONS.map(({ value, label }) => (
                            <button
                                key={value}
                                onClick={() => setPropertyType(value)}
                                className={`px-8 py-3.5 rounded-full border-2 font-bold text-[14px] transition-all ${propertyType === value
                                    ? "border-[#0095FF] text-[#0095FF] bg-white dark:bg-gray-900"
                                    : "border-gray-100 dark:border-gray-800 text-gray-400 dark:text-gray-500 hover:border-gray-200"
                                    }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                {/*
                    Optional on purpose. An owner who does not know the count, or does
                    not want to state one, leaves these blank and the listing simply
                    says nothing — which is what every listing created before this
                    field existed does. Hidden entirely for Land.
                */}
                {hasRoomCounts && (
                    <div>
                        <div className="grid grid-cols-2 gap-6">
                            {roomCountInput("Bedrooms", bedrooms, setBedrooms, "e.g. 3")}
                            {roomCountInput("Bathrooms", bathrooms, setBathrooms, "e.g. 2")}
                        </div>
                        <p className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 mt-3">
                            {isEditMode
                                ? "Optional. Leave blank to keep the counts already saved."
                                : "Optional. Leave blank if you would rather not state a count."}
                        </p>
                    </div>
                )}

                {/*
                    Affects only what this owner is shown about their own candidates:
                    we grade each one's verified income against this figure and show a
                    band. It is never a filter and never rejects anybody — the owner
                    still sees every candidate and still chooses.
                */}
                <div>
                    <label className="block text-[13px] font-bold text-[#1A1A1A] dark:text-gray-200 mb-2">
                        Rent as a share of a tenant&apos;s income
                    </label>
                    <div className="relative max-w-[180px]">
                        <input
                            type="number"
                            min={10}
                            max={60}
                            value={maxRentToIncome}
                            onChange={(e) => setMaxRentToIncome(e.target.value)}
                            placeholder="40"
                            className="w-full rounded-[14px] border border-[#F2F2F2] dark:border-gray-800 bg-white dark:bg-gray-900 px-4 py-3 pr-9 text-[14px] font-semibold text-[#1A1A1A] dark:text-gray-100 outline-none focus:border-[#0095FF]"
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[14px] font-semibold text-gray-400">
                            %
                        </span>
                    </div>
                    <p className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 mt-3">
                        Optional, between 10 and 60. We use it to tell you how comfortably
                        each candidate&apos;s verified income covers this rent. Leave blank
                        for 40%, and nobody is ever rejected by it.
                    </p>
                </div>

                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Property Title<span className="text-red-500">*</span>
                    </label>
                    <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Aliart House"
                        className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100 placeholder:text-gray-300 dark:placeholder:text-gray-600"
                    />
                </div>

                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Description<span className="text-red-500">*</span>
                    </label>
                    <textarea
                        value={description}
                        onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
                        placeholder="Enter property description..."
                        rows={5}
                        className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100 placeholder:text-gray-300 dark:placeholder:text-gray-600 resize-none leading-relaxed"
                    />
                    <div className="mt-2 text-[12px] font-bold text-gray-400 dark:text-gray-500 text-right">
                        {description.length}/1000 characters
                    </div>
                </div>

                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Availability Status<span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                        <select
                            value={availability}
                            onChange={(e) => setAvailability(parseInt(e.target.value) as AvailabilityStatus)}
                            className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100 appearance-none bg-white dark:bg-gray-900 cursor-pointer"
                        >
                            <option value={AvailabilityStatus.Available}>Available</option>
                            <option value={AvailabilityStatus.Rented}>Rented</option>
                            <option value={AvailabilityStatus.UnderOffer}>Under offer</option>
                            <option value={AvailabilityStatus.Sold}>Sold</option>
                        </select>
                        <ChevronDown className="absolute right-6 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500 pointer-events-none" size={20} />
                    </div>
                </div>
            </div>

            <div className="space-y-10">
                <div className="space-y-4">
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Address<span className="text-red-500"> *</span>
                    </label>
                    <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Alirat street"
                        className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100 placeholder:text-gray-300 dark:placeholder:text-gray-600 mb-4"
                    />
                    <div className="grid grid-cols-2 gap-4">
                        <input
                            type="text"
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            placeholder="City e.g. Ikeja"
                            className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100 placeholder:text-gray-300 dark:placeholder:text-gray-600"
                        />
                        <div className="relative">
                            <select
                                value={state}
                                onChange={(e) => setState(e.target.value)}
                                className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100 appearance-none bg-white dark:bg-gray-900 cursor-pointer"
                            >
                                {NIGERIAN_STATES.map((option) => (
                                    <option key={option} value={option}>{option}</option>
                                ))}
                            </select>
                            <ChevronDown className="absolute right-6 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500 pointer-events-none" size={18} />
                        </div>
                    </div>
                </div>

                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Features
                    </label>
                    <div className="flex flex-wrap gap-3">
                        {FEATURES.map((feature) => (
                            <button
                                key={feature}
                                onClick={() => toggleFeature(feature)}
                                className={`px-6 py-3 rounded-full border-2 font-bold text-[13px] transition-all ${selectedFeatures.includes(feature)
                                    ? "border-[#0095FF] text-[#0095FF] bg-white dark:bg-gray-900"
                                    : "border-gray-50 text-gray-400 dark:text-gray-500 hover:border-gray-100"
                                    }`}
                            >
                                {feature}
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Photos & Videos (Multiple)<span className="text-red-500">*</span>
                    </label>

                    <div
                        onClick={() => fileInputRef.current?.click()}
                        className="bg-gray-50/50 dark:bg-gray-800/50 border-2 border-dashed border-gray-100 dark:border-gray-800 rounded-2xl py-12 flex flex-col items-center justify-center cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                    >
                        <div className="w-12 h-12 rounded-full bg-white dark:bg-gray-900 shadow-sm flex items-center justify-center mb-4">
                            <Upload size={24} className="text-gray-400 dark:text-gray-500" />
                        </div>
                        <span className="text-[16px] font-bold text-gray-400 dark:text-gray-500">Upload Images or Videos</span>
                        <p className="text-[11px] font-bold text-gray-300 mt-2 uppercase tracking-wide">
                            JPG, PNG, GIF, WEBP, BMP images or MP4, MOV, AVI, MKV, WEBM videos, max 4MB (up to 10 files)
                        </p>
                    </div>
                    <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleImageUpload}
                        multiple
                        accept="image/*,video/*"
                        className="hidden"
                    />
                    {imageError && (
                        <p className="text-[12px] text-red-500 font-semibold mt-3">{imageError}</p>
                    )}

                    <div className="flex flex-wrap gap-4 mt-6">
                        {existingFileItems.map((file, index) => {
                            const isVideo = file.type === PropertyFileType.Video;
                            return (
                                <div key={file.id} className="relative w-20 h-20 rounded-xl overflow-hidden border border-gray-100 dark:border-gray-800 group bg-black">
                                    <button
                                        type="button"
                                        onClick={() => setLightboxIndex(index)}
                                        className="absolute inset-0 w-full h-full cursor-zoom-in"
                                    >
                                        {isVideo ? (
                                            <>
                                                <video src={file.fileUrl} muted preload="metadata" className="w-full h-full object-cover" />
                                                <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                                                    <Play size={16} className="text-white" fill="white" />
                                                </div>
                                            </>
                                        ) : (
                                            <Image src={file.fileUrl} alt="Existing property photo" fill className="object-cover" />
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); handleDeleteExistingFile(file.id); }}
                                        disabled={isDeletingFile}
                                        className="absolute top-1 right-1 w-6 h-6 bg-red-500 rounded-full flex items-center justify-center text-white opacity-80 hover:opacity-100 transition-opacity shadow-lg disabled:opacity-50"
                                    >
                                        <X size={14} strokeWidth={3} />
                                    </button>
                                </div>
                            );
                        })}
                        {previews.map((preview, index) => {
                            const isVideo = images[index]?.type.startsWith("video/") ?? false;
                            return (
                                <div key={index} className="relative w-20 h-20 rounded-xl overflow-hidden border border-gray-100 dark:border-gray-800 group bg-black">
                                    <button
                                        type="button"
                                        onClick={() => setLightboxIndex(existingFileUrls.length + index)}
                                        className="absolute inset-0 w-full h-full cursor-zoom-in"
                                    >
                                        {isVideo ? (
                                            <>
                                                <video src={preview} muted preload="metadata" className="w-full h-full object-cover" />
                                                <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                                                    <Play size={16} className="text-white" fill="white" />
                                                </div>
                                            </>
                                        ) : (
                                            <Image src={preview} alt={`Preview ${index}`} fill className="object-cover" />
                                        )}
                                    </button>
                                    <button
                                        onClick={(e) => { e.stopPropagation(); removeImage(index); }}
                                        className="absolute top-1 right-1 w-6 h-6 bg-red-500 rounded-full flex items-center justify-center text-white opacity-80 hover:opacity-100 transition-opacity shadow-lg"
                                    >
                                        <X size={14} strokeWidth={3} />
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </div>

                <button
                    onClick={() => setStep(2)}
                    disabled={!isStep1Valid}
                    className={`w-full py-5 rounded-[20px] font-black text-[18px] font-montserrat transition-all mt-10 shadow-lg ${isStep1Valid
                        ? "bg-[#0B2545] text-white hover:bg-[#071A33]"
                        : "bg-gray-200 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed"
                        }`}
                >
                    Continue
                </button>
            </div>
        </div>
    );

    const renderStep2 = () => (
        <div className="max-w-4xl">
            <div className="space-y-10">
                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Listing Type<span className="text-red-500">*</span>
                    </label>
                    <div className="flex gap-4">
                        <button
                            onClick={() => setListingType(PropertyLeaseType.Sale)}
                            className={`px-12 py-3.5 rounded-full border-2 font-bold text-[14px] transition-all ${listingType === PropertyLeaseType.Sale
                                ? "border-[#0095FF] text-[#0095FF] bg-white dark:bg-gray-900"
                                : "border-gray-100 dark:border-gray-800 text-gray-400 dark:text-gray-500 hover:border-gray-200"
                                }`}
                        >
                            Sale
                        </button>
                        <button
                            onClick={() => setListingType(PropertyLeaseType.Rent)}
                            className={`px-12 py-3.5 rounded-full border-2 font-bold text-[14px] transition-all ${listingType === PropertyLeaseType.Rent
                                ? "border-[#0095FF] text-[#0095FF] bg-white dark:bg-gray-900"
                                : "border-gray-100 dark:border-gray-800 text-gray-400 dark:text-gray-500 hover:border-gray-200"
                                }`}
                        >
                            Rent
                        </button>
                    </div>
                </div>

                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Price (Per Year)<span className="text-red-500">*</span>
                    </label>
                    <div className="relative max-w-xs">
                        <div className="absolute left-6 top-1/2 -translate-y-1/2 text-[#1A1A1A] dark:text-gray-100 font-bold">₦</div>
                        <input
                            type="text"
                            value={price}
                            onChange={(e) => setPrice(e.target.value)}
                            placeholder="350,000"
                            className="w-full pl-12 pr-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100"
                        />
                    </div>
                </div>

                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Contact Name<span className="text-red-500">*</span>
                    </label>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <input
                            type="text"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            placeholder="First Name"
                            className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100"
                        />
                        <input
                            type="text"
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                            placeholder="Last Name"
                            className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100"
                        />
                    </div>
                </div>

                <div>
                    <label className="block text-[12px] font-black text-[#1A1A1A] dark:text-gray-100 uppercase tracking-wider mb-4">
                        Phone Number<span className="text-red-500">*</span>
                    </label>
                    <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+234 000000000000"
                        className="w-full px-6 py-4 rounded-xl border border-gray-100 dark:border-gray-800 focus:outline-none focus:border-[#0095FF] font-medium text-[#1A1A1A] dark:text-gray-100"
                    />
                </div>

                <div className="flex justify-end pt-4">
                    <button
                        onClick={() => setStep(3)}
                        disabled={!isStep2Valid}
                        className={`w-full md:w-96 py-5 rounded-[20px] font-black text-[18px] font-montserrat transition-all shadow-lg ${isStep2Valid
                            ? "bg-[#0B2545] text-white hover:bg-[#071A33]"
                            : "bg-gray-200 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed"
                            }`}
                    >
                        Continue
                    </button>
                </div>
            </div>
        </div>
    );

    const renderStep3 = () => (
        <div className="space-y-12">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-[20px] p-10 shadow-sm">
                    <h2 className="text-[24px] font-black text-[#1A1A1A] dark:text-gray-100 mb-8">Property Details</h2>
                    <div className="space-y-6">
                        <div className="flex justify-between items-start gap-4">
                            <span className="text-[12px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest">Property Type</span>
                            <span className="text-[14px] font-bold text-[#1A1A1A] dark:text-gray-100">{propertyTypeLabel(propertyType)}</span>
                        </div>
                        <div className="flex justify-between items-start gap-4">
                            <span className="text-[12px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest">Property Title</span>
                            <span className="text-[14px] font-bold text-[#1A1A1A] dark:text-gray-100 text-right">{title}</span>
                        </div>
                        <div className="space-y-3">
                            <span className="text-[12px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest block">Description</span>
                            <p className="text-[13px] font-bold text-[#1A1A1A] dark:text-gray-100 leading-relaxed">{description}</p>
                        </div>
                        {hasRoomCounts && (bedrooms.trim() !== "" || bathrooms.trim() !== "") && (
                            <div className="flex justify-between items-start gap-4">
                                <span className="text-[12px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest">Rooms</span>
                                <span className="text-[14px] font-bold text-[#1A1A1A] dark:text-gray-100 text-right">
                                    {[
                                        bedrooms.trim() !== "" ? `${bedrooms} bed` : null,
                                        bathrooms.trim() !== "" ? `${bathrooms} bath` : null,
                                    ].filter(Boolean).join(" · ")}
                                </span>
                            </div>
                        )}
                        <div className="flex justify-between items-start gap-4">
                            <span className="text-[12px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest">Address</span>
                            <span className="text-[14px] font-bold text-[#1A1A1A] dark:text-gray-100 text-right">{address}, {city}, {state}</span>
                        </div>
                    </div>
                </div>

                <div className="space-y-8">
                    <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-[20px] p-8 shadow-sm">
                        <h2 className="text-[24px] font-black text-[#1A1A1A] dark:text-gray-100 mb-8">Pricing & Contact</h2>
                        <div className="space-y-6">
                            <div className="flex justify-between items-center">
                                <span className="text-[12px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest">Price</span>
                                <span className="text-[14px] font-black text-[#1A1A1A] dark:text-gray-100">₦ {parseFloat(price).toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-[12px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest">Contact</span>
                                <span className="text-[14px] font-bold text-[#1A1A1A] dark:text-gray-100">{firstName} {lastName}</span>
                            </div>
                        </div>
                    </div>

                    <div className="pt-8 text-center space-y-4">
                        {isEditMode ? (
                            <>
                                <p className="text-[12px] font-bold text-gray-400 dark:text-gray-500">
                                    {existingPropertyResponse?.data?.isPublished
                                        ? "Review your changes, then save."
                                        : "Save your changes, and publish now or keep it as a draft."}
                                </p>
                                {!existingPropertyResponse?.data?.isPublished && (
                                    <button
                                        onClick={() => handleUpdate(true)}
                                        disabled={isUpdating || isSettingPublished}
                                        className="w-full py-5 rounded-[20px] bg-[#0B2545] text-white font-black text-[18px] font-montserrat hover:bg-[#071A33] transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-60"
                                    >
                                        {isUpdating || isSettingPublished ? <Loader2 className="animate-spin" /> : "Save & Publish"}
                                    </button>
                                )}
                                <button
                                    onClick={() => handleUpdate(false)}
                                    disabled={isUpdating || isSettingPublished}
                                    className={existingPropertyResponse?.data?.isPublished
                                        ? "w-full py-5 rounded-[20px] bg-[#0B2545] text-white font-black text-[18px] font-montserrat hover:bg-[#071A33] transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-60"
                                        : "w-full py-4 rounded-[20px] border-2 border-[#0B2545] text-[#0B2545] font-bold text-[15px] font-montserrat hover:bg-[#0B2545]/5 transition-all flex items-center justify-center gap-2 disabled:opacity-60"}
                                >
                                    {isUpdating ? <Loader2 className="animate-spin" /> : "Save Changes"}
                                </button>
                            </>
                        ) : (
                            <>
                                {awaitingVerification ? (
                                    <p className="text-[12px] font-bold text-amber-600 dark:text-amber-500">
                                        Save this as a draft for now — you can publish it as soon as your identity verification is approved.
                                    </p>
                                ) : (
                                    <p className="text-[12px] font-bold text-gray-400 dark:text-gray-500">Publish to list it for renters and buyers now, or save as a draft to publish later.</p>
                                )}
                                <button
                                    // Unverified: explain rather than attempt. The server rejects
                                    // this anyway, so calling it would only surface a toast the
                                    // owner can't act on.
                                    onClick={() => (awaitingVerification ? setShowKycModal(true) : handlePublish(true))}
                                    disabled={isCreating}
                                    className="w-full py-5 rounded-[20px] bg-[#0B2545] text-white font-black text-[18px] font-montserrat hover:bg-[#071A33] transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-60"
                                >
                                    {isCreating ? <Loader2 className="animate-spin" /> : "Publish Property"}
                                </button>
                                <button
                                    onClick={() => handlePublish(false)}
                                    disabled={isCreating}
                                    className="w-full py-4 rounded-[20px] border-2 border-[#0B2545] text-[#0B2545] font-bold text-[15px] font-montserrat hover:bg-[#0B2545]/5 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                                >
                                    Save as Draft
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </div>

            <PropertyPublishedModal
                isOpen={isPublishedModalOpen}
                onClose={() => { setIsPublishedModalOpen(false); window.location.href = "/properties"; }}
            />

            {duplicateWarning && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md transition-all animate-in fade-in duration-300 p-4">
                    <div className="bg-white dark:bg-gray-900 rounded-[24px] max-w-md w-full p-6 sm:p-8 max-h-[85vh] overflow-y-auto shadow-2xl border border-gray-100 dark:border-gray-800 flex flex-col items-center text-center animate-in zoom-in-95 duration-200">
                        <div className="w-16 h-16 rounded-full bg-amber-50 flex items-center justify-center mb-6">
                            <svg className="w-8 h-8 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                            </svg>
                        </div>

                        <h2 className="text-[22px] font-black text-[#1A1A1A] dark:text-gray-100 font-montserrat mb-3">
                            Similar Listing Found
                        </h2>

                        <p className="text-gray-500 dark:text-gray-500 text-sm font-medium leading-relaxed mb-2">
                            A listing already exists at this address:
                        </p>
                        <p className="text-[#1A1A1A] dark:text-gray-100 text-sm font-bold mb-1">
                            {duplicateWarning.title}
                        </p>
                        <p className="text-gray-500 dark:text-gray-500 text-xs font-medium mb-8">
                            {duplicateWarning.address}
                        </p>

                        <div className="flex gap-4 w-full">
                            <button
                                onClick={() => setDuplicateWarning(null)}
                                className="flex-1 py-3 rounded-full border border-gray-200 dark:border-gray-800 font-bold text-sm text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-all"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleConfirmDuplicate}
                                disabled={isCreating}
                                className="flex-1 py-3 rounded-full bg-[#0B2545] text-white font-bold text-sm hover:opacity-90 transition-all disabled:opacity-50"
                            >
                                Continue Anyway
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );

    return (
        <div className="w-full">
            <button
                onClick={() => {
                    if (step === 1) window.location.href = "/properties";
                    else if (step === 2) setStep(1);
                    else setStep(2);
                }}
                className="flex items-center gap-2 text-[#0095FF] font-bold text-sm mb-8 hover:opacity-80 transition-opacity"
            >
                <ChevronLeft size={20} />
                Back
            </button>

            <h1 className="text-[32px] font-black text-[#1A1A1A] dark:text-gray-100 font-montserrat mb-12">
                {step === 1 ? "Step 1: Property Details" : step === 2 ? "Step 2: Pricing & Contact" : "Preview All Information"}
            </h1>

            {step === 1 ? renderStep1() : step === 2 ? renderStep2() : renderStep3()}

            {showKycModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md transition-all animate-in fade-in duration-300">
                    <div className="bg-white dark:bg-gray-900 rounded-[24px] max-w-md w-full p-6 sm:p-8 max-h-[85vh] overflow-y-auto shadow-2xl border border-gray-100 dark:border-gray-800 flex flex-col items-center text-center animate-in zoom-in-95 duration-200">
                        {/* Shield Warning Icon */}
                        <div className="w-16 h-16 rounded-full bg-amber-50 flex items-center justify-center mb-6">
                            <svg className="w-8 h-8 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                            </svg>
                        </div>

                        <h2 className="text-[22px] font-black text-[#1A1A1A] dark:text-gray-100 font-montserrat mb-3">
                            KYC Verification Required
                        </h2>

                        <p className="text-gray-500 dark:text-gray-500 text-sm font-medium leading-relaxed mb-8">
                            Renters need to know who they&apos;re dealing with, so we check every
                            lister&apos;s ID before their listing goes live. You can save this as a
                            draft now and publish it the moment you&apos;re approved.
                        </p>

                        <div className="flex flex-col gap-3 w-full">
                            {/* Action 1: Complete KYC */}
                            <Link
                                href="/kyc/personal-info"
                                className="w-full py-4 rounded-xl bg-[#0B2545] hover:bg-[#071A33] text-white font-bold text-sm transition-all text-center"
                            >
                                Complete KYC Verification
                            </Link>

                            {/* Action 2: back to the form, not out of it. Previously this
                                sent people to the dashboard, which discarded whatever they
                                had already typed. */}
                            <button
                                onClick={() => setShowKycModal(false)}
                                className="w-full py-3.5 rounded-xl font-bold text-sm text-gray-400 dark:text-gray-500 hover:text-gray-600 transition-all text-center mt-2"
                            >
                                Keep editing this listing
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {lightboxIndex !== null && allPreviewItems.length > 0 && (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4"
                    onClick={() => setLightboxIndex(null)}
                >
                    <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" />
                    <button
                        onClick={() => setLightboxIndex(null)}
                        className="absolute top-6 right-6 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors z-10"
                    >
                        <X size={24} />
                    </button>
                    {allPreviewItems.length > 1 && (
                        <>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setLightboxIndex((i) => ((i ?? 0) - 1 + allPreviewItems.length) % allPreviewItems.length);
                                }}
                                className="absolute left-6 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors z-10"
                            >
                                <ChevronLeft size={22} />
                            </button>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setLightboxIndex((i) => ((i ?? 0) + 1) % allPreviewItems.length);
                                }}
                                className="absolute right-6 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors z-10"
                            >
                                <ChevronRight size={22} />
                            </button>
                        </>
                    )}
                    <div className="relative w-[90vw] h-[85vh]" onClick={(e) => e.stopPropagation()}>
                        {allPreviewItems[lightboxIndex].isVideo ? (
                            <video
                                key={allPreviewItems[lightboxIndex].url}
                                src={allPreviewItems[lightboxIndex].url}
                                controls
                                autoPlay
                                className="w-full h-full object-contain"
                            />
                        ) : (
                            <Image
                                src={allPreviewItems[lightboxIndex].url}
                                alt="Property photo preview"
                                fill
                                sizes="90vw"
                                className="object-contain"
                            />
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
