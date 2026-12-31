import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ImagePlus,
  Leaf,
  Loader2,
  MapPin,
  RefreshCw,
  Sprout,
  Star,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { SafeImage } from '../SafeImage';
import {
  FARMING_METHODS,
  getDistrictsForState,
  INDIAN_STATES,
  PRODUCT_UNITS,
} from '../../constants/indiaLocations';
import {
  createProduct,
  deleteProductImageAsset,
  updateProduct,
  uploadProductImageAssetWithProgress,
} from '../../services/marketplaceService';
import {
  CLOUDINARY_MAX_PRODUCT_IMAGES,
  validateCloudinaryFile,
} from '../../services/cloudinaryService';
import {
  computeDiscountPercent,
  type Category,
  type FarmerProfile,
  type FarmingMethod,
  type Product,
  type ProductImageAsset,
  type ProductStatus,
  type Store,
} from '../../types';

const MAX_IMAGES = CLOUDINARY_MAX_PRODUCT_IMAGES;

interface ImageSlot {
  id: string;
  previewUrl: string;
  source: 'remote' | 'file';
  file?: File;
  remoteUrl?: string;
  publicId?: string;
  progress?: number;
  uploading?: boolean;
  error?: string;
}

interface ProductFormSectionProps {
  sellerId: string;
  store: Store | null;
  farmerProfile: FarmerProfile | null;
  fallbackFarmerName: string;
  categories: Category[];
  editingProduct: Product | null;
  onCancelEdit: () => void;
  onSaved: (productId: string, mode: 'created' | 'updated', productName: string) => void;
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
}

function resolveInitialCategoryId(product: Product | null, available: Category[]): string {
  const activeList = available.filter((c) => c.active);
  if (product) {
    const byId = available.find((c) => c.id === product.categoryId);
    if (byId) return byId.id;
    const byName = available.find(
      (c) => c.name.toLowerCase() === product.categoryName.toLowerCase()
    );
    if (byName) return byName.id;
  }
  return activeList[0]?.id || available[0]?.id || '';
}

function resolveInitialFarmingMethod(product: Product | null): FarmingMethod {
  if (product?.farmingMethod) return product.farmingMethod;
  if (product?.organic === false) return 'Conventional';
  return 'Organic';
}

export function ProductFormSection({
  sellerId,
  store,
  farmerProfile,
  fallbackFarmerName,
  categories,
  editingProduct,
  onCancelEdit,
  onSaved,
  onNotify,
}: ProductFormSectionProps) {
  const defaultState = editingProduct?.state || store?.state || farmerProfile?.state || 'Tamil Nadu';
  const defaultDistricts = getDistrictsForState(defaultState);
  const defaultDistrict =
    editingProduct?.district ||
    store?.district ||
    farmerProfile?.district ||
    defaultDistricts[0] ||
    '';

  const [name, setName] = useState(editingProduct?.name || '');
  const [categoryKey, setCategoryKey] = useState(() =>
    resolveInitialCategoryId(editingProduct, categories)
  );
  const [description, setDescription] = useState(editingProduct?.description || '');
  const [price, setPrice] = useState(editingProduct ? String(editingProduct.price) : '');
  const [marketPrice, setMarketPrice] = useState(
    editingProduct?.mrp ? String(editingProduct.mrp) : ''
  );
  const [stock, setStock] = useState(editingProduct ? String(editingProduct.stock) : '25');
  const [unit, setUnit] = useState(editingProduct?.unit || 'kg');
  const [minOrderQty, setMinOrderQty] = useState(
    editingProduct ? String(editingProduct.minOrderQty || 1) : '1'
  );
  const [maxOrderQty, setMaxOrderQty] = useState(
    editingProduct ? String(editingProduct.maxOrderQty || 20) : '20'
  );
  const [harvestDate, setHarvestDate] = useState(editingProduct?.harvestDate || '');
  const [expiryDate, setExpiryDate] = useState(editingProduct?.expiryDate || '');
  const [farmingMethod, setFarmingMethod] = useState<FarmingMethod>(() =>
    resolveInitialFarmingMethod(editingProduct)
  );
  const [stateVal, setStateVal] = useState(defaultState);
  const [district, setDistrict] = useState(defaultDistrict);
  const [village, setVillage] = useState(
    editingProduct?.village || store?.village || farmerProfile?.village || ''
  );
  const [pickupAddress, setPickupAddress] = useState(
    editingProduct?.pickupAddress || farmerProfile?.farmAddress || ''
  );
  const [deliveryAvailable, setDeliveryAvailable] = useState(
    editingProduct ? editingProduct.deliveryAvailable : true
  );
  const [status, setStatus] = useState<ProductStatus>(editingProduct?.status || 'active');

  const [imageSlots, setImageSlots] = useState<ImageSlot[]>(() => {
    const assetsByUrl = new Map<string, string>();
    (editingProduct?.imageAssets || []).forEach((asset) => {
      if (asset.secure_url && asset.public_id) {
        assetsByUrl.set(asset.secure_url, asset.public_id);
      }
    });
    return (editingProduct?.images || []).map((url, idx) => ({
      id: `remote_${idx}_${Date.now()}`,
      previewUrl: url,
      source: 'remote' as const,
      remoteUrl: url,
      publicId: assetsByUrl.get(url),
    }));
  });
  const [removedAssets, setRemovedAssets] = useState<ProductImageAsset[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [dragging, setDragging] = useState(false);
  const [replaceSlotId, setReplaceSlotId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [showOptionalDetails, setShowOptionalDetails] = useState(true);

  const addFilesInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const numericPrice = Number(price) || 0;
  const numericMarketPrice = marketPrice ? Number(marketPrice) : 0;
  const numericStock = stock === '' ? -1 : Number(stock);

  const discountPercent = useMemo(
    () => computeDiscountPercent(numericPrice, numericMarketPrice || undefined),
    [numericPrice, numericMarketPrice]
  );

  const savingsPerUnit = useMemo(() => {
    if (numericMarketPrice > numericPrice && numericPrice > 0) {
      return Number((numericMarketPrice - numericPrice).toFixed(2));
    }
    return 0;
  }, [numericPrice, numericMarketPrice]);

  const liveCategoryOptions = useMemo(
    () => categories.filter((c) => c.active || (editingProduct && c.id === editingProduct.categoryId)),
    [categories, editingProduct]
  );

  useEffect(() => {
    if (liveCategoryOptions.length === 0) {
      if (categoryKey !== '') setCategoryKey('');
      return;
    }
    const stillExists = liveCategoryOptions.some((c) => c.id === categoryKey);
    if (!stillExists) {
      setCategoryKey(liveCategoryOptions[0].id);
    }
  }, [liveCategoryOptions, categoryKey]);

  const selectedCategory =
    liveCategoryOptions.find((c) => c.id === categoryKey) || liveCategoryOptions[0] || null;

  const availableDistricts = useMemo(() => getDistrictsForState(stateVal), [stateVal]);

  const validateSingleFile = (file: File): string | null =>
    validateCloudinaryFile(file, 'product');

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;

    const remaining = MAX_IMAGES - imageSlots.length;
    if (remaining <= 0) {
      onNotify(`You can upload up to ${MAX_IMAGES} images per product.`, 'info');
      return;
    }

    const nextSlots: ImageSlot[] = [];
    for (const file of incoming.slice(0, remaining)) {
      const err = validateSingleFile(file);
      if (err) {
        onNotify(err, 'error');
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.push(previewUrl);
      nextSlots.push({
        id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        previewUrl,
        source: 'file',
        file,
        progress: 0,
      });
    }

    if (incoming.length > remaining) {
      onNotify(`Only ${remaining} more image slot(s) available (max ${MAX_IMAGES}).`, 'info');
    }

    if (nextSlots.length > 0) {
      setImageSlots((prev) => [...prev, ...nextSlots]);
      setErrors((prev) => {
        const next = { ...prev };
        delete next.images;
        return next;
      });
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleReplaceFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !replaceSlotId) return;

    const err = validateSingleFile(file);
    if (err) {
      onNotify(err, 'error');
      setReplaceSlotId(null);
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    objectUrlsRef.current.push(previewUrl);

    setImageSlots((prev) =>
      prev.map((slot) => {
        if (slot.id !== replaceSlotId) return slot;
        if (slot.source === 'remote' && slot.remoteUrl && slot.publicId) {
          setRemovedAssets((old) => [
            ...old,
            { secure_url: slot.remoteUrl!, public_id: slot.publicId! },
          ]);
        }
        return {
          id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          previewUrl,
          source: 'file',
          file,
          progress: 0,
        };
      })
    );
    setReplaceSlotId(null);
  };

  const handleRemoveImage = (slotId: string) => {
    const target = imageSlots.find((s) => s.id === slotId);
    if (target?.source === 'remote' && target.remoteUrl && target.publicId) {
      setRemovedAssets((prev) => [
        ...prev,
        { secure_url: target.remoteUrl!, public_id: target.publicId! },
      ]);
    }
    setImageSlots((prev) => prev.filter((s) => s.id !== slotId));
  };

  const handleSetCover = (slotId: string) => {
    setImageSlots((prev) => {
      const idx = prev.findIndex((s) => s.id === slotId);
      if (idx <= 0) return prev;
      const chosen = prev[idx];
      return [chosen, ...prev.filter((_, i) => i !== idx)];
    });
  };

  const handleAddImageUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      onNotify('Please enter a valid http(s) image URL.', 'error');
      return;
    }
    if (imageSlots.length >= MAX_IMAGES) {
      onNotify(`Maximum ${MAX_IMAGES} images allowed per product.`, 'info');
      return;
    }
    setImageSlots((prev) => [
      ...prev,
      {
        id: `url_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        previewUrl: trimmed,
        source: 'remote',
        remoteUrl: trimmed,
      },
    ]);
    setUrlInput('');
    setErrors((prev) => {
      const next = { ...prev };
      delete next.images;
      return next;
    });
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) {
      next.name = 'Enter a clear product name (at least 2 characters).';
    }
    if (!selectedCategory) {
      next.category = 'Select an active product category.';
    }
    if (description.trim().length < 4) {
      next.description = 'Add a short product description (at least 4 characters).';
    }
    if (!price || Number.isNaN(Number(price)) || Number(price) <= 0) {
      next.price = 'Enter a valid selling price greater than ₹0.';
    } else if (Number(price) > 500000) {
      next.price = 'Selling price cannot exceed ₹5,00,000.';
    }
    if (marketPrice && (Number.isNaN(Number(marketPrice)) || Number(marketPrice) < 0)) {
      next.marketPrice = 'Enter a valid market price.';
    }
    if (stock === '' || Number.isNaN(Number(stock)) || Number(stock) < 0) {
      next.stock = 'Enter available quantity (0 or greater).';
    }
    if (Number(minOrderQty || 1) < 1) {
      next.minOrderQty = 'Minimum order must be at least 1.';
    }
    if (Number(maxOrderQty || 1) < Number(minOrderQty || 1)) {
      next.maxOrderQty = 'Max order must be greater than or equal to min order.';
    }
    if (!stateVal.trim()) {
      next.state = 'Select an Indian state.';
    }
    if (!district.trim()) {
      next.district = 'Select a district.';
    }
    if (village.trim().length > 0 && village.trim().length < 2) {
      next.village = 'Village name must be at least 2 characters.';
    }
    if (harvestDate && expiryDate && expiryDate < harvestDate) {
      next.expiryDate = 'Expiry date cannot be earlier than harvest date.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) {
      onNotify('Please fix the highlighted fields before saving.', 'error');
      return;
    }

    setSaving(true);
    try {
      const pendingCount = imageSlots.filter((s) => s.source === 'file' && s.file).length;
      let uploadedDone = 0;

      const finalImages: string[] = [];
      const finalAssets: ProductImageAsset[] = [];
      for (const slot of imageSlots) {
        if (slot.source === 'remote' && slot.remoteUrl) {
          finalImages.push(slot.remoteUrl);
          if (slot.publicId) {
            finalAssets.push({ secure_url: slot.remoteUrl, public_id: slot.publicId });
          }
        } else if (slot.source === 'file' && slot.file) {
          uploadedDone += 1;
          setUploadStatusText(`Uploading image ${uploadedDone} of ${pendingCount}...`);
          setImageSlots((prev) =>
            prev.map((s) =>
              s.id === slot.id ? { ...s, uploading: true, progress: 5, error: undefined } : s
            )
          );
          try {
            const asset = await uploadProductImageAssetWithProgress(slot.file, (pct) => {
              setImageSlots((prev) =>
                prev.map((s) => (s.id === slot.id ? { ...s, progress: pct } : s))
              );
            });
            setImageSlots((prev) =>
              prev.map((s) =>
                s.id === slot.id
                  ? {
                      ...s,
                      source: 'remote',
                      remoteUrl: asset.secure_url,
                      publicId: asset.public_id,
                      uploading: false,
                      progress: 100,
                      error: undefined,
                    }
                  : s
              )
            );
            finalImages.push(asset.secure_url);
            finalAssets.push(asset);
          } catch (uploadErr) {
            const uploadMsg =
              uploadErr instanceof Error ? uploadErr.message : `Failed to upload "${slot.file.name}".`;
            setImageSlots((prev) =>
              prev.map((s) =>
                s.id === slot.id ? { ...s, uploading: false, progress: 0, error: uploadMsg } : s
              )
            );
            throw new Error(uploadMsg);
          }
        }
      }

      if (!selectedCategory) {
        throw new Error('Select an active product category before saving.');
      }

      if (finalImages.length === 0) {
        const catFallback = selectedCategory.imageUrl;
        if (catFallback) {
          finalImages.push(catFallback);
        }
      }

      setUploadStatusText(editingProduct ? 'Saving product updates...' : 'Publishing to marketplace...');

      const cleanPrice = Number(Number(price).toFixed(2));
      const cleanMarketPrice =
        marketPrice && Number(marketPrice) > 0 ? Number(Number(marketPrice).toFixed(2)) : undefined;
      const cleanStock = Math.max(0, Math.floor(Number(stock)));
      const cleanMin = Math.max(1, Math.floor(Number(minOrderQty || 1)));
      const cleanMax = Math.max(
        cleanMin,
        Math.floor(Number(maxOrderQty || Math.max(10, cleanStock || 1)))
      );
      const effectiveFarmerName =
        farmerProfile?.fullName || store?.ownerName || fallbackFarmerName || 'Local Farmer';
      const effectiveStoreName =
        store?.storeName || farmerProfile?.farmName || `${effectiveFarmerName}'s Farm`;

      const payload = {
        farmerName: effectiveFarmerName,
        name: name.trim(),
        description: description.trim(),
        categoryId: selectedCategory.id,
        categoryName: selectedCategory.name,
        images: finalImages.slice(0, MAX_IMAGES),
        imageAssets: finalAssets.slice(0, MAX_IMAGES),
        price: cleanPrice,
        mrp: cleanMarketPrice,
        discountPercent: computeDiscountPercent(cleanPrice, cleanMarketPrice),
        unit,
        stock: cleanStock,
        minOrderQty: cleanMin,
        maxOrderQty: cleanMax,
        harvestDate: harvestDate || undefined,
        expiryDate: expiryDate || undefined,
        farmingMethod,
        organic: farmingMethod === 'Organic',
        state: stateVal,
        district,
        village: village.trim() || undefined,
        pickupAddress: pickupAddress.trim() || undefined,
        deliveryAvailable,
        status,
      };

      if (editingProduct) {
        await updateProduct(editingProduct.id, {
          ...payload,
          storeName: effectiveStoreName,
        });
        if (removedAssets.length > 0) {
          void Promise.all(
            removedAssets.map((asset) => deleteProductImageAsset(asset.public_id))
          );
          setRemovedAssets([]);
        }
        onSaved(editingProduct.id, 'updated', payload.name);
      } else {
        const newId = await createProduct(sellerId, effectiveStoreName, payload);
        onSaved(newId, 'created', payload.name);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save product. Please try again.';
      onNotify(msg, 'error');
    } finally {
      setSaving(false);
      setUploadStatusText('');
    }
  };

  const fieldCls = (hasErr?: boolean) =>
    `w-full px-3.5 py-2.5 rounded-xl border bg-white text-sm text-charcoal-900 placeholder:text-charcoal-500/70 transition-colors focus:outline-none focus:ring-2 focus:ring-leaf-500/35 focus:border-forest-900 ${
      hasErr ? 'border-red-500 bg-red-50/30' : 'border-border-hairline'
    }`;

  const previewImg = imageSlots[0]?.previewUrl;
  const displayLocation = village.trim() ? `${village.trim()}, ${district}` : `${district}, ${stateVal}`;

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-charcoal-500">
            <button
              type="button"
              onClick={onCancelEdit}
              className="inline-flex items-center gap-1 hover:text-forest-900 font-medium cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to My Products
            </button>
            <span aria-hidden="true">·</span>
            <span className="text-fresh-600 font-semibold">Uzhavan Direct</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-forest-900">
            {editingProduct ? `Edit Product — ${editingProduct.name}` : 'Add New Product'}
          </h2>
          <p className="text-sm text-charcoal-500">
            Add your fresh produce with photos, pricing, quantity, and pickup location.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {editingProduct && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-4 py-2.5 rounded-xl border border-border-hairline bg-white hover:bg-fresh-50 text-charcoal-900 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
            >
              Cancel Edit
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {uploadStatusText || 'Saving...'}
              </>
            ) : editingProduct ? (
              'Save Changes'
            ) : status === 'active' ? (
              'Add Product'
            ) : (
              'Save as Draft'
            )}
          </button>
        </div>
      </div>

      {/* Main 2-column layout */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6 items-start">
        {/* LEFT COLUMN: Form Sections */}
        <div className="space-y-6">
          {/* Section 1: Basic Information */}
          <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
            <div className="flex items-center gap-3 pb-3 border-b border-border-hairline">
              <span className="w-7 h-7 rounded-lg bg-forest-900 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                01
              </span>
              <Sprout className="w-4 h-4 text-fresh-600" />
              <h3 className="font-display text-base font-bold text-forest-900">
                Basic Product Information
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="prod-name" className="text-xs font-semibold text-charcoal-700">
                  Product Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="prod-name"
                  required
                  value={name}
                  maxLength={140}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errors.name) setErrors((p) => ({ ...p, name: '' }));
                  }}
                  placeholder="e.g. Country Tomatoes, Ponni Raw Rice"
                  className={fieldCls(Boolean(errors.name))}
                />
                {errors.name && (
                  <p className="text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {errors.name}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prod-category" className="text-xs font-semibold text-charcoal-700">
                  Product Category <span className="text-red-600">*</span>
                </label>
                <select
                  id="prod-category"
                  value={categoryKey}
                  onChange={(e) => {
                    setCategoryKey(e.target.value);
                    if (errors.category) setErrors((p) => ({ ...p, category: '' }));
                  }}
                  className={`${fieldCls(Boolean(errors.category))} cursor-pointer`}
                >
                  {liveCategoryOptions.length === 0 ? (
                    <option value="">No active categories available</option>
                  ) : (
                    liveCategoryOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
                {errors.category && (
                  <p className="text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {errors.category}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="prod-desc" className="text-xs font-semibold text-charcoal-700">
                  Product Description <span className="text-red-600">*</span>
                </label>
                <span className="text-[11px] text-charcoal-500 tabular-nums">
                  {description.length}/1500
                </span>
              </div>
              <textarea
                id="prod-desc"
                rows={4}
                required
                maxLength={1500}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (errors.description) setErrors((p) => ({ ...p, description: '' }));
                }}
                placeholder="Describe variety, freshness, taste, soil/cultivation method, storage advice, and best uses..."
                className={fieldCls(Boolean(errors.description))}
              />
              {errors.description && (
                <p className="text-xs text-red-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {errors.description}
                </p>
              )}
            </div>

            {/* Farming Type Selector */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-charcoal-700 block">
                Farming Type <span className="text-red-600">*</span>
              </span>
              <div className="grid grid-cols-3 gap-2 p-1.5 bg-fresh-50 border border-border-hairline rounded-xl">
                {FARMING_METHODS.map((method) => {
                  const active = farmingMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setFarmingMethod(method)}
                      className={`py-2.5 px-3 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        active
                          ? 'bg-forest-900 text-white shadow-sm'
                          : 'text-charcoal-700 hover:bg-white'
                      }`}
                    >
                      {method === 'Organic' && <Leaf className="w-3.5 h-3.5 text-leaf-400" />}
                      {method}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 2: Pricing & Inventory */}
          <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border-hairline">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg bg-forest-900 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                  02
                </span>
                <h3 className="font-display text-base font-bold text-forest-900">
                  Pricing &amp; Quantity
                </h3>
              </div>
              {discountPercent > 0 ? (
                <span className="text-xs font-semibold text-fresh-600 tabular-nums">
                  {discountPercent}% discount · Save ₹{savingsPerUnit} per {unit}
                </span>
              ) : (
                <span className="text-xs text-charcoal-500">
                  Set Market Price above Selling Price to show discount
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="prod-price" className="text-xs font-semibold text-charcoal-700">
                  Selling Price (₹) <span className="text-red-600">*</span>
                </label>
                <input
                  id="prod-price"
                  type="number"
                  min={1}
                  step="any"
                  required
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    if (errors.price) setErrors((p) => ({ ...p, price: '' }));
                  }}
                  placeholder="60"
                  className={`${fieldCls(Boolean(errors.price))} tabular-nums`}
                />
                {errors.price && (
                  <p className="text-xs text-red-600">{errors.price}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prod-mrp" className="text-xs font-semibold text-charcoal-700">
                  Market Price (₹)
                </label>
                <input
                  id="prod-mrp"
                  type="number"
                  min={0}
                  step="any"
                  value={marketPrice}
                  onChange={(e) => {
                    setMarketPrice(e.target.value);
                    if (errors.marketPrice) setErrors((p) => ({ ...p, marketPrice: '' }));
                  }}
                  placeholder="80"
                  className={`${fieldCls(Boolean(errors.marketPrice))} tabular-nums`}
                />
                {errors.marketPrice && (
                  <p className="text-xs text-red-600">{errors.marketPrice}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prod-stock" className="text-xs font-semibold text-charcoal-700">
                  Available Quantity <span className="text-red-600">*</span>
                </label>
                <input
                  id="prod-stock"
                  type="number"
                  min={0}
                  step="1"
                  required
                  value={stock}
                  onChange={(e) => {
                    setStock(e.target.value);
                    if (errors.stock) setErrors((p) => ({ ...p, stock: '' }));
                  }}
                  placeholder="25"
                  className={`${fieldCls(Boolean(errors.stock))} tabular-nums`}
                />
                {errors.stock ? (
                  <p className="text-xs text-red-600">{errors.stock}</p>
                ) : numericStock === 0 ? (
                  <p className="text-[11px] font-medium text-red-700">
                    Shown as Out of Stock
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prod-unit" className="text-xs font-semibold text-charcoal-700">
                  Unit <span className="text-red-600">*</span>
                </label>
                <select
                  id="prod-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className={`${fieldCls(false)} cursor-pointer`}
                >
                  {PRODUCT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Live Pricing Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-mint-50 border border-border-hairline text-xs">
              <div>
                <p className="text-charcoal-500">Your Selling Price</p>
                <p className="font-display text-lg font-bold text-forest-900 tabular-nums mt-0.5">
                  {numericPrice > 0 ? `₹${numericPrice}` : '—'}{' '}
                  <span className="text-xs font-normal text-charcoal-500">/ {unit}</span>
                </p>
              </div>
              <div>
                <p className="text-charcoal-500">Market Reference Price</p>
                <p className="font-display text-lg font-bold text-charcoal-700 tabular-nums mt-0.5">
                  {numericMarketPrice > 0 ? `₹${numericMarketPrice}` : 'Not set'}
                </p>
              </div>
              <div>
                <p className="text-charcoal-500">Auto-Calculated Discount</p>
                <p
                  className={`font-display text-lg font-bold tabular-nums mt-0.5 ${
                    discountPercent > 0 ? 'text-fresh-600' : 'text-charcoal-500'
                  }`}
                >
                  {discountPercent > 0 ? `${discountPercent}% OFF` : '0%'}
                </p>
              </div>
            </div>

          </div>

          {/* Section 3: Location & Pickup Location */}
          <div className="bg-white border border-border-hairline rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
            <div className="flex items-center gap-3 pb-3 border-b border-border-hairline">
              <span className="w-7 h-7 rounded-lg bg-forest-900 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                03
              </span>
              <MapPin className="w-4 h-4 text-fresh-600" />
              <h3 className="font-display text-base font-bold text-forest-900">
                State, District &amp; Pickup Location
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="prod-state" className="text-xs font-semibold text-charcoal-700">
                  State <span className="text-red-600">*</span>
                </label>
                <select
                  id="prod-state"
                  value={stateVal}
                  onChange={(e) => {
                    const nextState = e.target.value;
                    setStateVal(nextState);
                    const nextDists = getDistrictsForState(nextState);
                    setDistrict(nextDists[0] || '');
                  }}
                  className={`${fieldCls(Boolean(errors.state))} cursor-pointer`}
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                {errors.state && <p className="text-xs text-red-600">{errors.state}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prod-district" className="text-xs font-semibold text-charcoal-700">
                  District <span className="text-red-600">*</span>
                </label>
                <select
                  id="prod-district"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className={`${fieldCls(Boolean(errors.district))} cursor-pointer`}
                >
                  {availableDistricts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                {errors.district && <p className="text-xs text-red-600">{errors.district}</p>}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prod-pickup" className="text-xs font-semibold text-charcoal-700">
                Pickup Location
              </label>
              <textarea
                id="prod-pickup"
                rows={2}
                maxLength={300}
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                placeholder="Farm gate, village, landmark, and PIN code for smooth pickup..."
                className={fieldCls(false)}
              />
            </div>
          </div>

          {/* Collapsible Optional Details (preserves all existing fields cleanly) */}
          <div className="bg-white border border-border-hairline rounded-2xl overflow-hidden shadow-sm">
            <button
              type="button"
              onClick={() => setShowOptionalDetails((prev) => !prev)}
              aria-expanded={showOptionalDetails}
              className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-fresh-50/50 transition-colors cursor-pointer"
            >
              <div>
                <p className="font-display text-sm font-bold text-forest-900">
                  Additional Details (Optional)
                </p>
                <p className="text-xs text-charcoal-500 mt-0.5">
                  Village, harvest &amp; expiry dates, min/max order quantity, delivery option, and visibility
                </p>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-forest-900 shrink-0 transition-transform duration-200 ${
                  showOptionalDetails ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showOptionalDetails && (
              <div className="px-5 sm:px-6 pb-6 pt-2 space-y-4 border-t border-border-hairline">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="prod-min" className="text-xs font-semibold text-charcoal-700">
                      Min Order Qty
                    </label>
                    <input
                      id="prod-min"
                      type="number"
                      min={1}
                      value={minOrderQty}
                      onChange={(e) => setMinOrderQty(e.target.value)}
                      className={`${fieldCls(Boolean(errors.minOrderQty))} tabular-nums`}
                    />
                    {errors.minOrderQty && (
                      <p className="text-xs text-red-600">{errors.minOrderQty}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="prod-max" className="text-xs font-semibold text-charcoal-700">
                      Max Order Qty
                    </label>
                    <input
                      id="prod-max"
                      type="number"
                      min={1}
                      value={maxOrderQty}
                      onChange={(e) => setMaxOrderQty(e.target.value)}
                      className={`${fieldCls(Boolean(errors.maxOrderQty))} tabular-nums`}
                    />
                    {errors.maxOrderQty && (
                      <p className="text-xs text-red-600">{errors.maxOrderQty}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="prod-harvest"
                      className="text-xs font-semibold text-charcoal-700 flex items-center gap-1"
                    >
                      <Calendar className="w-3.5 h-3.5 text-fresh-600" />
                      Harvest Date
                    </label>
                    <input
                      id="prod-harvest"
                      type="date"
                      value={harvestDate}
                      onChange={(e) => setHarvestDate(e.target.value)}
                      className={fieldCls(false)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="prod-expiry" className="text-xs font-semibold text-charcoal-700">
                      Expiry Date
                    </label>
                    <input
                      id="prod-expiry"
                      type="date"
                      value={expiryDate}
                      min={harvestDate || undefined}
                      onChange={(e) => {
                        setExpiryDate(e.target.value);
                        if (errors.expiryDate) setErrors((p) => ({ ...p, expiryDate: '' }));
                      }}
                      className={fieldCls(Boolean(errors.expiryDate))}
                    />
                    {errors.expiryDate && (
                      <p className="text-xs text-red-600">{errors.expiryDate}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="prod-village" className="text-xs font-semibold text-charcoal-700">
                    Village / Town
                  </label>
                  <input
                    id="prod-village"
                    value={village}
                    maxLength={120}
                    onChange={(e) => {
                      setVillage(e.target.value);
                      if (errors.village) setErrors((p) => ({ ...p, village: '' }));
                    }}
                    placeholder="e.g. Thiruvaiyaru"
                    className={fieldCls(Boolean(errors.village))}
                  />
                  {errors.village && <p className="text-xs text-red-600">{errors.village}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border-hairline">
                  <label className="flex items-center gap-3 p-3.5 rounded-xl bg-fresh-50 border border-border-hairline cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deliveryAvailable}
                      onChange={(e) => setDeliveryAvailable(e.target.checked)}
                      className="w-4 h-4 accent-forest-900"
                    />
                    <div>
                      <p className="text-xs font-semibold text-charcoal-900">Home Delivery Available</p>
                      <p className="text-[11px] text-charcoal-500">
                        Dispatch through Uzhavan Direct delivery partners
                      </p>
                    </div>
                  </label>

                  <div className="space-y-1">
                    <label htmlFor="prod-status" className="text-xs font-semibold text-charcoal-700">
                      Listing Visibility
                    </label>
                    <select
                      id="prod-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ProductStatus)}
                      className={`${fieldCls(false)} cursor-pointer`}
                    >
                      <option value="active">Active — Publish immediately to Marketplace</option>
                      <option value="draft">Draft — Save privately</option>
                      <option value="inactive">Inactive — Hidden from customers</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Multi-Image Upload + Live Preview */}
        <div className="space-y-6 xl:sticky xl:top-24">
          {/* Multi-Image Uploader */}
          <div className="bg-white border border-border-hairline rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-border-hairline">
              <div className="flex items-center gap-2">
                <ImagePlus className="w-4 h-4 text-fresh-600" />
                <h3 className="font-display text-sm font-bold text-forest-900">
                  Product Image Upload
                </h3>
              </div>
              <span className="text-xs text-charcoal-500 tabular-nums">
                {imageSlots.length}/{MAX_IMAGES}
              </span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => addFilesInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-all duration-200 ${
                dragging
                  ? 'border-forest-900 bg-fresh-100'
                  : 'border-leaf-500/45 bg-fresh-50/70 hover:border-forest-900 hover:bg-fresh-50'
              }`}
            >
              <UploadCloud className="w-9 h-9 mx-auto text-forest-900 mb-2" />
              <p className="text-xs font-semibold text-forest-900">
                Click to upload or drag and drop photos
              </p>
              <p className="text-[11px] text-charcoal-500 mt-1">
                Multiple JPG, PNG, or WebP images · max 5 MB each · up to 8 images · stored securely on Cloudinary
              </p>
              <input
                ref={addFilesInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <input
                ref={replaceFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleReplaceFileChange}
                className="hidden"
              />
            </div>

            {/* Optional direct URL */}
            <div className="flex gap-2">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddImageUrl();
                  }
                }}
                placeholder="Or paste image URL (https://...)"
                className="flex-1 px-3 py-2 rounded-xl border border-border-hairline text-xs bg-white focus:outline-none focus:border-forest-900"
              />
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="px-3 py-2 rounded-xl bg-fresh-100 hover:bg-leaf-500/30 text-forest-900 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
              >
                Add
              </button>
            </div>

            {/* Previews Grid */}
            {imageSlots.length > 0 && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                {imageSlots.map((slot, index) => (
                  <div
                    key={slot.id}
                    className={`relative group rounded-xl overflow-hidden border bg-earth-50 ${
                      index === 0 ? 'border-forest-900 ring-1 ring-forest-900/20' : 'border-border-hairline'
                    }`}
                  >
                    <div className="aspect-[4/3] overflow-hidden">
                      <SafeImage
                        src={slot.previewUrl}
                        alt={`Product preview ${index + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    {index === 0 && (
                      <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-forest-900 text-white text-[10px] font-semibold">
                        Cover
                      </span>
                    )}

                    {slot.uploading && (
                      <div className="absolute inset-0 bg-forest-950/65 flex flex-col items-center justify-center text-white text-[11px] font-semibold gap-1.5">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span className="tabular-nums">{slot.progress || 0}%</span>
                      </div>
                    )}

                    {slot.error && !slot.uploading && (
                      <div className="absolute inset-0 bg-red-950/80 flex flex-col items-center justify-center p-2 text-center text-white text-[10px] font-medium gap-1">
                        <AlertCircle className="w-4 h-4 text-red-200 shrink-0" />
                        <span className="line-clamp-3">{slot.error}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-1 px-2 py-1.5 bg-white border-t border-border-hairline">
                      {index > 0 ? (
                        <button
                          type="button"
                          onClick={() => handleSetCover(slot.id)}
                          className="text-[11px] font-semibold text-forest-900 hover:underline cursor-pointer"
                        >
                          Cover
                        </button>
                      ) : (
                        <span className="text-[11px] text-fresh-600 font-medium inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Main
                        </span>
                      )}

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setReplaceSlotId(slot.id);
                            replaceFileInputRef.current?.click();
                          }}
                          title="Replace image"
                          aria-label={`Replace image ${index + 1}`}
                          className="p-1 text-charcoal-500 hover:text-forest-900 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(slot.id)}
                          title="Remove image"
                          aria-label={`Remove image ${index + 1}`}
                          className="p-1 text-charcoal-500 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Marketplace Card Preview */}
          <div className="bg-fresh-50 border border-border-hairline rounded-2xl p-5 space-y-3">
            <p className="text-xs font-semibold text-forest-900">
              Marketplace Preview
            </p>
            <div className="bg-white border border-border-hairline rounded-2xl overflow-hidden shadow-sm">
              <div className="relative aspect-[4/3] bg-fresh-100/50 overflow-hidden">
                {previewImg ? (
                  <SafeImage
                    src={previewImg}
                    alt={name || 'Product preview'}
                    fallbackLabel={selectedCategory?.name || 'Category'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-forest-900/50 gap-1.5">
                    <ImagePlus className="w-7 h-7" />
                    <span className="text-xs">Upload photo to preview</span>
                  </div>
                )}
                {discountPercent > 0 && (
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-md bg-leaf-500 text-forest-950 text-xs font-bold tabular-nums">
                    {discountPercent}% off
                  </span>
                )}
              </div>

              <div className="p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs text-charcoal-500 truncate">
                  <span>{selectedCategory?.name || 'Category'}</span>
                  <span aria-hidden="true">·</span>
                  <span className={farmingMethod === 'Organic' ? 'text-fresh-600 font-semibold' : ''}>
                    {farmingMethod}
                  </span>
                </div>
                <p className="font-semibold text-[15px] text-forest-900 line-clamp-1">
                  {name.trim() || 'Your Product Name'}
                </p>
                <p className="text-xs text-charcoal-500 truncate">
                  {farmerProfile?.fullName || store?.ownerName || fallbackFarmerName || 'Farmer'} · {displayLocation}
                </p>
                <p
                  className={`text-[11px] font-medium tabular-nums ${
                    numericStock <= 0
                      ? 'text-red-700'
                      : numericStock <= 5
                        ? 'text-harvest-600'
                        : 'text-fresh-600'
                  }`}
                >
                  {numericStock <= 0
                    ? 'Out of stock'
                    : `${numericStock} ${unit} available`}
                </p>
                <div className="pt-2.5 mt-2 border-t border-border-hairline flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="font-display text-lg font-bold text-forest-900">
                      ₹{numericPrice > 0 ? numericPrice : '0'}
                    </span>
                    <span className="text-xs text-charcoal-500">/ {unit}</span>
                    {numericMarketPrice > numericPrice && (
                      <span className="text-xs text-charcoal-500 line-through">
                        ₹{numericMarketPrice}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-0.5 text-xs text-charcoal-700 font-medium">
                    <Star className="w-3 h-3 fill-harvest-500 text-harvest-500" />
                    New
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Submit Action Bar (for long forms on mobile/desktop) */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5 rounded-2xl bg-fresh-50 border border-leaf-500/35">
        <p className="text-xs text-forest-900">
          Products marked <strong>Active</strong> appear immediately in the Customer Marketplace.
        </p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancelEdit}
            className="px-4 py-2.5 rounded-xl border border-border-hairline bg-white hover:bg-fresh-100/50 text-charcoal-900 text-xs font-semibold cursor-pointer transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {uploadStatusText || 'Publishing...'}
              </>
            ) : editingProduct ? (
              'Update Product'
            ) : (
              'Publish Product'
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
