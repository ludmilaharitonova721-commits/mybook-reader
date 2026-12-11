"use client";

import { useState, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Upload, Image, Book, X, Check, Loader2, Search, Plus } from "lucide-react";

const bookFormSchema = z.object({
  title: z.string().min(1, "Укажите название книги"),
  author: z.string().min(1, "Укажите автора книги"),
  genre: z.string().optional(),
  description: z.string().optional(),
  collection: z.string().optional(),
  format: z.string(),
  isbn: z.string().optional(),
  tags: z.array(z.string()),
});

type BookFormData = z.infer<typeof bookFormSchema>;

interface Collection {
  id: string;
  name: string;
}

interface BookAddDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onBookAdded: (book: BookFormData & { coverImage?: File; bookFile?: File }) => Promise<void>;
  collections: Collection[];
}

const BOOK_FORMATS = [{ value: "txt", label: "TXT" }, { value: "epub", label: "EPUB" }, { value: "pdf", label: "PDF" }, { value: "fb2", label: "FB2" }, { value: "rtf", label: "RTF" }, { value: "docx", label: "DOCX" }, { value: "xlsx", label: "XLSX" }];

export const BookAddDialog = ({ isOpen, onClose, onBookAdded, collections }: BookAddDialogProps) => {
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [coverImage, setCoverImage] = useState<File | null>(null);
  const [bookFile, setBookFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [isLookingUpISBN, setIsLookingUpISBN] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const form = useForm<BookFormData>({
    resolver: zodResolver(bookFormSchema),
    defaultValues: {
      title: "",
      author: "",
      genre: "",
      description: "",
      collection: "",
      format: "txt",
      isbn: "",
      tags: [],
    },
  });

  const handleFileUpload = (file: File) => {
    if (!file || !file.type.startsWith("image/")) {
      setFileError("Для обложки выберите изображение PNG, JPG или другого поддерживаемого браузером формата.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFileError("Размер изображения обложки не должен превышать 10 МБ.");
      setCoverImage(null);
      setCoverPreview(null);
      return;
    }

    setFileError("");
    setCoverImage(file);
    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target?.result === "string") {
        setCoverPreview(event.target.result);
      } else {
        setFileError("Не удалось прочитать изображение обложки.");
        setCoverImage(null);
        setCoverPreview(null);
      }
    };
    reader.onerror = () => {
      setFileError("Не удалось прочитать изображение обложки.");
      setCoverImage(null);
      setCoverPreview(null);
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      handleFileUpload(files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFileUpload(files[0]);
    }
  };

  const addTag = () => {
    const trimmedTag = tagInput.trim();
    if (trimmedTag && !form.getValues("tags").includes(trimmedTag)) {
      const currentTags = form.getValues("tags");
      form.setValue("tags", [...currentTags, trimmedTag]);
      setTagInput("");
    }
  };

  const removeTag = (tagToRemove: string) => {
    const currentTags = form.getValues("tags");
    form.setValue("tags", currentTags.filter(tag => tag !== tagToRemove));
  };

  const handleTagInputKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addTag();
    }
  };

  const lookupISBN = async () => {
    setFileError("Автопоиск по ISBN пока не подключён. Укажите название и автора вручную.");
  };

  const onSubmit = async (data: BookFormData) => {
    setIsLoading(true);
    try {
      await onBookAdded({ ...data, coverImage: coverImage || undefined, bookFile: bookFile || undefined });
      setIsSuccess(true);
      
      // Reset form and state after short delay to show success
      setTimeout(() => {
        form.reset();
        setCoverImage(null);
        setCoverPreview(null);
        setBookFile(null);
        setFileError("");
        setTagInput("");
        setIsSuccess(false);
        onClose();
      }, 1500);
    } catch (error) {
      console.error("Failed to add book:", error);
      setFileError(error instanceof Error ? error.message : "Не удалось добавить книгу. Проверьте файл и попробуйте снова.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    if (!isLoading) {
      form.reset();
      setCoverImage(null);
      setCoverPreview(null);
      setBookFile(null);
      setFileError("");
      setTagInput("");
      setIsSuccess(false);
      onClose();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Book className="h-5 w-5" />
            Добавить книгу
          </DialogTitle>
        </DialogHeader>

        {!isSuccess && (
          <section className="space-y-2 rounded-xl border p-4">
            <FormLabel htmlFor="book-file">Файл книги (TXT, EPUB, PDF, FB2, RTF, DOCX или XLSX)</FormLabel>
            <Input
              id="book-file"
              type="file"
              accept=".txt,.epub,.pdf,.fb2,.rtf,.docx,.xlsx,text/plain,application/epub+zip,application/pdf,application/x-fictionbook+xml,application/rtf,text/rtf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                const selected = event.target.files?.[0] ?? null;
                if (!selected) return;
                const isTxt = selected.name.toLowerCase().endsWith(".txt") || selected.type === "text/plain";
                const isEpub = selected.name.toLowerCase().endsWith(".epub") || selected.type === "application/epub+zip";
                const isPdf = selected.name.toLowerCase().endsWith(".pdf") || selected.type === "application/pdf";
                const isFb2 = selected.name.toLowerCase().endsWith(".fb2");
                const isRtf = selected.name.toLowerCase().endsWith(".rtf") || selected.type === "application/rtf" || selected.type === "text/rtf";
                const isDocx = selected.name.toLowerCase().endsWith(".docx") || selected.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
                const isXlsx = selected.name.toLowerCase().endsWith(".xlsx") || selected.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
                if (!isTxt && !isEpub && !isPdf && !isFb2 && !isRtf && !isDocx && !isXlsx) {
                  setFileError("Поддерживаются TXT, EPUB, PDF, FB2, RTF, DOCX и XLSX.");
                  setBookFile(null);
                  event.target.value = "";
                  return;
                }
                const sizeLimit = isPdf ? 50 * 1024 * 1024 : isEpub || isDocx || isXlsx ? 20 * 1024 * 1024 : (isFb2 || isRtf) ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
                if (!selected.size || selected.size > sizeLimit) {
                  setFileError(isPdf ? "PDF: максимум 50 МБ." : isEpub ? "EPUB: максимум 20 МБ." : (isFb2 || isRtf) ? "FB2/RTF: максимум 10 МБ." : isDocx ? "DOCX: максимум 20 МБ." : isXlsx ? "XLSX: максимум 20 МБ." : "TXT: максимум 5 МБ.");
                  setBookFile(null);
                  event.target.value = "";
                  return;
                }
                setFileError("");
                setBookFile(selected);
                if (!form.getValues("title")) {
                  form.setValue("title", selected.name.replace(/\.(txt|epub|pdf|fb2|rtf|docx|xlsx)$/i, ""));
                }
                if ((isEpub || isPdf || isFb2 || isRtf || isDocx) && !form.getValues("author")) {
                  form.setValue("author", "Автор не указан");
                }
                form.setValue("format", isPdf ? "pdf" : isEpub ? "epub" : isFb2 ? "fb2" : isRtf ? "rtf" : isDocx ? "docx" : "txt");
              }}
            />
            <p className="text-xs text-muted-foreground">TXT до 5 МБ, EPUB до 20 МБ, PDF до 50 МБ, FB2/RTF до 10 МБ, DOCX до 20 МБ. В DOCX сохраняются заголовки, базовое начертание и таблицы; сложная вёрстка, изображения и колонтитулы могут отличаться. PDF открывается постранично; для сканированных страниц доступно OCR в читалке. Для OCR нужен интернет, чтобы загрузить движок и языковые данные.</p>
            {bookFile && <p className="text-sm text-emerald-700 dark:text-emerald-400">Выбран файл: {bookFile.name}</p>}
            {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
          </section>
        )}

        {isSuccess ? (
          <div className="flex flex-col items-center justify-center py-8 space-y-4">
            <div className="rounded-full bg-green-100 dark:bg-green-900 p-3">
              <Check className="h-8 w-8 text-green-600 dark:text-green-400" />
            </div>
            <div className="text-center">
              <h3 className="text-lg font-semibold text-green-800 dark:text-green-200">
                Книга успешно добавлена!
              </h3>
              <p className="text-sm text-green-600 dark:text-green-400 mt-1">
                Книга появилась в вашей библиотеке.
              </p>
            </div>
          </div>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              {/* Загрузка обложки */}
              <div className="space-y-2">
                <FormLabel>Обложка книги</FormLabel>
                <Card className="p-4">
                  <CardContent className="p-0">
                    {coverPreview ? (
                      <div className="relative">
                        <img
                          src={coverPreview}
                          alt="Предпросмотр обложки"
                          className="w-32 h-48 object-cover rounded-lg mx-auto"
                        />
                        <Button
                          type="button"
                          variant="destructive"
                          size="icon"
                          className="absolute -top-2 -right-2 h-6 w-6"
                          onClick={() => {
                            setCoverImage(null);
                            setCoverPreview(null);
                            if (fileInputRef.current) {
                              fileInputRef.current.value = "";
                            }
                          }}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ) : (
                      <div
                        className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
                          isDragOver
                            ? "border-primary bg-primary/10"
                            : "border-muted-foreground/25 hover:border-primary/50"
                        }`}
                        onDrop={handleDrop}
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                      >
                        <Image className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                        <p className="text-sm text-muted-foreground mb-2">
                          Перетащите изображение или{" "}
                          <button
                            type="button"
                            className="text-primary hover:underline"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            выберите файл
                          </button>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          PNG, JPG или JPEG, до 10 МБ
                        </p>
                      </div>
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                  </CardContent>
                </Card>
              </div>

              {/* ISBN */}
              <div className="space-y-2">
                <FormField
                  control={form.control}
                  name="isbn"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>ISBN (необязательно)</FormLabel>
                      <div className="flex gap-2">
                        <FormControl>
                          <Input
                            placeholder="Введите ISBN книги"
                            {...field}
                          />
                        </FormControl>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={lookupISBN}
                          disabled={!field.value || isLookingUpISBN}
                        >
                          {isLookingUpISBN ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Search className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Основная информация */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Название *</FormLabel>
                      <FormControl>
                        <Input placeholder="Введите название книги" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="author"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Автор *</FormLabel>
                      <FormControl>
                        <Input placeholder="Введите имя автора" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="genre"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Жанр</FormLabel>
                      <FormControl>
                        <Input placeholder="Например: роман, фантастика" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="format"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Формат файла</FormLabel>
                      <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Выберите формат" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {BOOK_FORMATS.map((format) => (
                            <SelectItem key={format.value} value={format.value}>
                              {format.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Коллекция */}
              <FormField
                control={form.control}
                name="collection"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Коллекция</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Выберите коллекцию" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {collections.map((collection) => (
                          <SelectItem key={collection.id} value={collection.id}>
                            {collection.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Описание */}
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Описание</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Краткое описание книги"
                        className="min-h-[100px]"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Теги */}
              <div className="space-y-2">
                <FormLabel>Теги</FormLabel>
                <div className="flex gap-2">
                  <Input
                    value={tagInput}
                    onChange={(event) => setTagInput(event.target.value)}
                    onKeyDown={handleTagInputKeyPress}
                    placeholder="Добавить тег"
                    aria-label="Добавить тег"
                  />
                  <Button type="button" variant="outline" onClick={addTag}>Добавить</Button>
                </div>
                {form.watch("tags").length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {form.watch("tags").map((tag) => (
                      <Badge key={tag} variant="secondary" className="gap-1">
                        {tag}
                        <button type="button" onClick={() => removeTag(tag)} aria-label={`Удалить тег ${tag}`}>
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={handleClose} disabled={isLoading}>
                  Отмена
                </Button>
                <Button type="submit" disabled={isLoading}>
                  {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Сохраняем…</> : "Сохранить книгу"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
};